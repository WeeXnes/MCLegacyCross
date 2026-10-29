import { MinecraftProfileDetails, SavedLocalSkin } from '../shared/types';
import { LauncherLogger } from './logger';
import { StorageService } from './storage';

const MC_PROFILE_URL = 'https://api.minecraftservices.com/minecraft/profile';
const MC_SKINS_URL = 'https://api.minecraftservices.com/minecraft/profile/skins';
const MC_SKIN_ACTIVE_URL =
  'https://api.minecraftservices.com/minecraft/profile/skins/active';
const MC_CAPES_ACTIVE_URL =
  'https://api.minecraftservices.com/minecraft/profile/capes/active';

export class SkinService {
  private static instance: SkinService;

  public static get shared(): SkinService {
    if (!SkinService.instance) {
      SkinService.instance = new SkinService();
    }
    return SkinService.instance;
  }

  private getActiveMicrosoftToken(): string {
    const account = StorageService.shared.getActiveAccount();
    if (account.type !== 'microsoft' || !account.accessToken) {
      throw new Error(
        'Please sign in with an official Microsoft account to sync skins or capes with Mojang.'
      );
    }
    return account.accessToken;
  }

  public async fetchMinecraftProfile(): Promise<MinecraftProfileDetails> {
    const token = this.getActiveMicrosoftToken();
    const resp = await fetch(MC_PROFILE_URL, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(
        `Failed to fetch Minecraft profile (HTTP ${resp.status}): ${errText}`
      );
    }

    const data = (await resp.json()) as MinecraftProfileDetails;
    return {
      id: data.id,
      name: data.name,
      skins: Array.isArray(data.skins) ? data.skins : [],
      capes: Array.isArray(data.capes) ? data.capes : [],
    };
  }

  public async uploadSkinFromDataUrl(
    dataUrl: string,
    variant: 'CLASSIC' | 'SLIM'
  ): Promise<MinecraftProfileDetails> {
    const token = this.getActiveMicrosoftToken();
    const base64Match = dataUrl.match(/^data:image\/png;base64,(.+)$/);
    const rawBase64 = base64Match ? base64Match[1] : dataUrl;
    const pngBuffer = Buffer.from(rawBase64, 'base64');

    const boundary = `----MCLegacySkinBoundary${Date.now().toString(16)}`;
    const parts: Buffer[] = [];

    // Variant field
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="variant"\r\n\r\n${variant.toLowerCase()}\r\n`,
        'utf-8'
      )
    );

    // File field
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="skin.png"\r\nContent-Type: image/png\r\n\r\n`,
        'utf-8'
      )
    );
    parts.push(pngBuffer);
    parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf-8'));

    const bodyBuffer = Buffer.concat(parts);

    const resp = await fetch(MC_SKINS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        Accept: 'application/json',
      },
      body: bodyBuffer,
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(
        `Skin upload failed (HTTP ${resp.status}): ${errText}`
      );
    }

    LauncherLogger.shared.log(
      `Successfully uploaded ${variant} skin to Mojang services.`,
      'INFO'
    );
    return await this.fetchMinecraftProfile();
  }

  public async uploadSkinFromUrl(
    skinUrl: string,
    variant: 'CLASSIC' | 'SLIM'
  ): Promise<MinecraftProfileDetails> {
    const token = this.getActiveMicrosoftToken();
    const resp = await fetch(MC_SKINS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        variant: variant.toLowerCase(),
        url: skinUrl.trim(),
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(
        `Skin URL update failed (HTTP ${resp.status}): ${errText}`
      );
    }

    LauncherLogger.shared.log(
      `Successfully set ${variant} skin from URL.`,
      'INFO'
    );
    return await this.fetchMinecraftProfile();
  }

  public async resetSkin(): Promise<MinecraftProfileDetails> {
    const token = this.getActiveMicrosoftToken();
    const resp = await fetch(MC_SKIN_ACTIVE_URL, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(
        `Failed to reset skin (HTTP ${resp.status}): ${errText}`
      );
    }

    LauncherLogger.shared.log('Reset active skin to default.', 'INFO');
    return await this.fetchMinecraftProfile();
  }

  public async setActiveCape(
    capeId: string | null
  ): Promise<MinecraftProfileDetails> {
    const token = this.getActiveMicrosoftToken();
    if (!capeId) {
      const resp = await fetch(MC_CAPES_ACTIVE_URL, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!resp.ok) {
        const errText = await resp.text();
        throw new Error(
          `Failed to unequip cape (HTTP ${resp.status}): ${errText}`
        );
      }
      LauncherLogger.shared.log('Unequipped active cape.', 'INFO');
    } else {
      const resp = await fetch(MC_CAPES_ACTIVE_URL, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ capeId }),
      });
      if (!resp.ok) {
        const errText = await resp.text();
        throw new Error(
          `Failed to equip cape (HTTP ${resp.status}): ${errText}`
        );
      }
      LauncherLogger.shared.log(`Equipped cape ${capeId}.`, 'INFO');
    }

    return await this.fetchMinecraftProfile();
  }

  public async fetchRemoteImageAsDataUrl(imageUrl: string): Promise<string> {
    const resp = await fetch(imageUrl);
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} fetching image`);
    }
    const arrayBuf = await resp.arrayBuffer();
    const base64 = Buffer.from(arrayBuf).toString('base64');
    return `data:image/png;base64,${base64}`;
  }

  public async fetchSkinByUsername(username: string): Promise<{
    username: string;
    uuid: string;
    skinDataUrl: string;
    variant: 'CLASSIC' | 'SLIM';
  }> {
    const clean = username.trim();
    if (!clean) {
      throw new Error('Enter a player username.');
    }

    const uuidResp = await fetch(
      `https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(
        clean
      )}`
    );
    if (!uuidResp.ok) {
      throw new Error(`Player '${clean}' not found on Mojang servers.`);
    }
    const uuidData = (await uuidResp.json()) as { id: string; name: string };

    const sessionResp = await fetch(
      `https://sessionserver.mojang.com/session/minecraft/profile/${uuidData.id}`
    );
    if (!sessionResp.ok) {
      throw new Error(`Could not load skin texture for '${uuidData.name}'.`);
    }
    const sessionData = (await sessionResp.json()) as {
      id: string;
      name: string;
      properties?: { name: string; value: string }[];
    };

    const texProp = sessionData.properties?.find((p) => p.name === 'textures');
    if (!texProp) {
      throw new Error(`No custom skin found for '${uuidData.name}'.`);
    }

    const decoded = JSON.parse(
      Buffer.from(texProp.value, 'base64').toString('utf-8')
    );
    const skinObj = decoded?.textures?.SKIN;
    if (!skinObj?.url) {
      throw new Error(`Player '${uuidData.name}' is using a default skin.`);
    }

    const variant: 'CLASSIC' | 'SLIM' =
      skinObj?.metadata?.model === 'slim' ? 'SLIM' : 'CLASSIC';
    const skinDataUrl = await this.fetchRemoteImageAsDataUrl(skinObj.url);

    return {
      username: uuidData.name,
      uuid: uuidData.id,
      skinDataUrl,
      variant,
    };
  }

  public saveLocalSkin(skin: SavedLocalSkin): SavedLocalSkin[] {
    return StorageService.shared.addSavedSkin(skin);
  }

  public deleteLocalSkin(id: string): SavedLocalSkin[] {
    return StorageService.shared.removeSavedSkin(id);
  }
}
