import { AuthAccount, DeviceCodeResponse } from '../shared/types';
import { LauncherLogger } from './logger';
import { StorageService } from './storage';

const CLIENT_ID = '00000000402b5328';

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
    LauncherLogger.shared.log(`Added offline profile '${clean}' (UUID: ${account.uuid})`, 'INFO');
    return StorageService.shared.addOrUpdateAccount(account);
  }

  public cancelDeviceCodeFlow(): void {
    this.isPolling = false;
  }

  public async requestMicrosoftDeviceCode(): Promise<DeviceCodeResponse> {
    const body = new URLSearchParams({
      client_id: CLIENT_ID,
      scope: 'XboxLive.signin offline_access',
    });

    const resp = await fetch(
      'https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      }
    );

    if (!resp.ok) {
      throw new Error(`Microsoft Device Code request failed (HTTP ${resp.status})`);
    }

    const data = (await resp.json()) as DeviceCodeResponse;
    LauncherLogger.shared.log(
      `Started Microsoft Device Code login. Code: ${data.user_code}`,
      'INFO'
    );
    return data;
  }

  public async pollForMicrosoftLogin(deviceCode: DeviceCodeResponse): Promise<AuthAccount> {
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

      const tokenResp = await fetch(
        'https://login.microsoftonline.com/consumers/oauth2/v2.0/token',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
        }
      );

      const tokenJson = (await tokenResp.json()) as any;
      if (tokenResp.ok && tokenJson.access_token) {
        this.isPolling = false;
        const account = await this.completeXboxAndMinecraftChain(tokenJson.access_token);
        StorageService.shared.addOrUpdateAccount(account);
        LauncherLogger.shared.log(
          `Successfully authenticated Microsoft account '${account.username}'`,
          'INFO'
        );
        return account;
      }

      if (tokenJson.error && tokenJson.error !== 'authorization_pending') {
        this.isPolling = false;
        throw new Error(`Microsoft login error: ${tokenJson.error_description || tokenJson.error}`);
      }
    }

    this.isPolling = false;
    throw new Error('Microsoft Device Code expired or was cancelled');
  }

  private async completeXboxAndMinecraftChain(msaAccessToken: string): Promise<AuthAccount> {
    // 1. Xbox Live Authenticate
    const xblResp = await fetch('https://user.auth.xboxlive.com/user/authenticate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        Properties: {
          AuthMethod: 'RPS',
          SiteName: 'user.auth.xboxlive.com',
          RpsTicket: `d=${msaAccessToken}`,
        },
        RelyingParty: 'http://auth.xboxlive.com',
        TokenType: 'JWT',
      }),
    });
    if (!xblResp.ok) {
      throw new Error(`Xbox Live authentication failed (${xblResp.status})`);
    }
    const xblData = (await xblResp.json()) as any;
    const xblToken = xblData.Token;
    const uhs = xblData.DisplayClaims?.xui?.[0]?.uhs;

    // 2. XSTS Authorize
    const xstsResp = await fetch('https://xsts.auth.xboxlive.com/xsts/authorize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        Properties: {
          SandboxId: 'RETAIL',
          UserTokens: [xblToken],
        },
        RelyingParty: 'rp://api.minecraftservices.com/',
        TokenType: 'JWT',
      }),
    });
    if (!xstsResp.ok) {
      throw new Error(`XSTS authorization failed (${xstsResp.status})`);
    }
    const xstsData = (await xstsResp.json()) as any;
    const xstsToken = xstsData.Token;

    // 3. Minecraft Services Login
    const mcLoginResp = await fetch(
      'https://api.minecraftservices.com/authentication/login_with_xbox',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identityToken: `XBL3.0 x=${uhs};${xstsToken}`,
        }),
      }
    );
    if (!mcLoginResp.ok) {
      throw new Error(`Minecraft Services login failed (${mcLoginResp.status})`);
    }
    const mcLoginData = (await mcLoginResp.json()) as any;
    const mcAccessToken = mcLoginData.access_token;

    // 4. Fetch Minecraft Profile
    const profileResp = await fetch('https://api.minecraftservices.com/minecraft/profile', {
      headers: { Authorization: `Bearer ${mcAccessToken}` },
    });
    if (!profileResp.ok) {
      throw new Error('This Microsoft account does not own Minecraft Java Edition.');
    }
    const profileData = (await profileResp.json()) as { id: string; name: string };

    return {
      id: `msa-${profileData.id}`,
      username: profileData.name,
      uuid: profileData.id,
      type: 'microsoft',
      accessToken: mcAccessToken,
    };
  }
}
