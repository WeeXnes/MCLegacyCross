import { AuthAccount, DeviceCodeResponse } from '../shared/types';
import { LauncherLogger } from './logger';
import { StorageService } from './storage';

const CLIENT_ID = '00000000402B5328';
const AUTHORIZE_URL = 'https://login.live.com/oauth20_connect.srf';
const TOKEN_URL = 'https://login.live.com/oauth20_token.srf';
const XBL_AUTH_URL = 'https://user.auth.xboxlive.com/user/authenticate';
const XSTS_AUTH_URL = 'https://xsts.auth.xboxlive.com/xsts/authorize';
const MC_LOGIN_URL = 'https://api.minecraftservices.com/authentication/login_with_xbox';
const MC_PROFILE_URL = 'https://api.minecraftservices.com/minecraft/profile';
const SCOPE = 'service::user.auth.xboxlive.com::MBI_SSL';

export class AuthService {
  private static instance: AuthService;
  private isPolling = false;

  public static get shared(): AuthService {
    if (!AuthService.instance) {
      AuthService.instance = new AuthService();
    }
    return AuthService.instance;
  }

  public addOfflineAccount(username: string): AuthAccount[] {
    const clean = username.trim();
    if (!clean) {
      return StorageService.shared.getAccounts();
    }
    const account = StorageService.shared.createDefaultOfflineAccount(clean);
    LauncherLogger.shared.log(
      `Added offline profile '${clean}' (UUID: ${account.uuid})`,
      'INFO'
    );
    return StorageService.shared.addOrUpdateAccount(account);
  }

  public cancelDeviceCodeFlow(): void {
    this.isPolling = false;
  }

  public async requestMicrosoftDeviceCode(): Promise<DeviceCodeResponse> {
    const body = new URLSearchParams({
      client_id: CLIENT_ID,
      scope: SCOPE,
      response_type: 'device_code',
    });

    const resp = await fetch(AUTHORIZE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(
        `Microsoft Device Code request failed (HTTP ${resp.status}): ${errText}`
      );
    }

    const data = (await resp.json()) as DeviceCodeResponse;
    LauncherLogger.shared.log(
      `Started Microsoft Device Code login. Code: ${data.user_code} (${data.verification_uri})`,
      'INFO'
    );
    return data;
  }

  public async pollForMicrosoftLogin(
    deviceCode: DeviceCodeResponse
  ): Promise<AuthAccount> {
    this.isPolling = true;
    const intervalMs = Math.max(deviceCode.interval || 5, 3) * 1000;
    const deadline = Date.now() + (deviceCode.expires_in || 900) * 1000;

    while (this.isPolling && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, intervalMs));
      if (!this.isPolling) {
        throw new Error('Authentication cancelled');
      }

      const body = new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        client_id: CLIENT_ID,
        device_code: deviceCode.device_code,
      });

      const tokenResp = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });

      const rawText = await tokenResp.text();
      let tokenJson: any = {};
      try {
        tokenJson = JSON.parse(rawText);
      } catch {
        tokenJson = {};
      }

      if (tokenResp.ok && tokenJson.access_token) {
        this.isPolling = false;
        const account = await this.completeXboxAndMinecraftChain(
          tokenJson.access_token
        );
        StorageService.shared.addOrUpdateAccount(account);
        LauncherLogger.shared.log(
          `Successfully authenticated Microsoft account '${account.username}'`,
          'INFO'
        );
        return account;
      }

      if (rawText.includes('authorization_pending')) {
        continue;
      }
      if (rawText.includes('expired_token')) {
        this.isPolling = false;
        throw new Error('Device code expired. Please try again.');
      }
      if (rawText.includes('authorization_declined')) {
        this.isPolling = false;
        throw new Error('Authorization was declined by the user.');
      }
      if (tokenJson.error) {
        this.isPolling = false;
        throw new Error(
          `Microsoft login error: ${
            tokenJson.error_description || tokenJson.error
          }`
        );
      }
    }

    this.isPolling = false;
    throw new Error('Microsoft Device Code expired or was cancelled');
  }

  private async completeXboxAndMinecraftChain(
    msAccessToken: string
  ): Promise<AuthAccount> {
    // 1. Xbox Live Authenticate (try candidate ticket prefixes just like WXLauncher)
    const candidates =
      msAccessToken.startsWith('d=') || msAccessToken.startsWith('t=')
        ? [msAccessToken, msAccessToken.slice(2)]
        : [`d=${msAccessToken}`, msAccessToken, `t=${msAccessToken}`];

    let xblToken = '';
    let uhs = '';
    let lastXblErr = '';

    for (const ticket of candidates) {
      const xblResp = await fetch(XBL_AUTH_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-xbl-contract-version': '1',
        },
        body: JSON.stringify({
          Properties: {
            AuthMethod: 'RPS',
            SiteName: 'user.auth.xboxlive.com',
            RpsTicket: ticket,
          },
          RelyingParty: 'http://auth.xboxlive.com',
          TokenType: 'JWT',
        }),
      });

      const xblText = await xblResp.text();
      if (xblResp.ok) {
        const xblData = JSON.parse(xblText);
        xblToken = xblData.Token;
        uhs = xblData.DisplayClaims?.xui?.[0]?.uhs;
        break;
      }
      lastXblErr = `HTTP ${xblResp.status}: ${xblText}`;
    }

    if (!xblToken || !uhs) {
      throw new Error(`Xbox Live authentication failed (${lastXblErr})`);
    }

    // 2. XSTS Authorize
    const relyingParties = [
      'rp://api.minecraftservices.com/',
      'rp://api.minecraftservices.com',
    ];
    let xstsToken = '';
    let lastXstsErr = '';

    for (const rp of relyingParties) {
      const xstsResp = await fetch(XSTS_AUTH_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-xbl-contract-version': '1',
        },
        body: JSON.stringify({
          Properties: {
            SandboxId: 'RETAIL',
            UserTokens: [xblToken],
          },
          RelyingParty: rp,
          TokenType: 'JWT',
        }),
      });

      const xstsText = await xstsResp.text();
      if (xstsResp.ok) {
        const xstsData = JSON.parse(xstsText);
        xstsToken = xstsData.Token;
        break;
      }
      lastXstsErr = xstsText;
      if (xstsText.includes('2148916233')) {
        throw new Error(
          'This Microsoft account does not have an Xbox profile. Please sign in to xbox.com first.'
        );
      }
      if (xstsText.includes('2148916238')) {
        throw new Error(
          'This account belongs to someone under 18 and must be added to a Microsoft Family group.'
        );
      }
    }

    if (!xstsToken) {
      throw new Error(`XSTS authorization failed: ${lastXstsErr}`);
    }

    // 3. Minecraft Services Login
    const mcLoginResp = await fetch(MC_LOGIN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        identityToken: `XBL3.0 x=${uhs};${xstsToken}`,
      }),
    });
    if (!mcLoginResp.ok) {
      const errText = await mcLoginResp.text();
      throw new Error(
        `Minecraft Services login failed (${mcLoginResp.status}): ${errText}`
      );
    }
    const mcLoginData = (await mcLoginResp.json()) as any;
    const mcAccessToken = mcLoginData.access_token;

    // 4. Fetch Minecraft Profile
    const profileResp = await fetch(MC_PROFILE_URL, {
      headers: {
        Authorization: `Bearer ${mcAccessToken}`,
        Accept: 'application/json',
      },
    });
    if (!profileResp.ok) {
      throw new Error(
        'This Microsoft account does not own Minecraft Java Edition.'
      );
    }
    const profileData = (await profileResp.json()) as {
      id: string;
      name: string;
    };

    return {
      id: `msa-${profileData.id}`,
      username: profileData.name,
      uuid: profileData.id,
      type: 'microsoft',
      accessToken: mcAccessToken,
    };
  }
}
