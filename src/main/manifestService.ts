import fs from 'fs';
import path from 'path';
import {
  ArgumentItem,
  LibraryInfo,
  MinecraftVersionSummary,
  ModLoaderVersionsMap,
  VersionDetails,
  VersionManifest,
} from '../shared/types';
import { LauncherLogger } from './logger';
import { StorageService } from './storage';
import { requiredJavaMajorForVersion } from './platform';
import { fetchForgeVersionProfile } from './forgeInstaller';

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';

export class ManifestService {
  private static instance: ManifestService;
  private cacheDir: string;
  private manifestFile: string;
  private manifest: VersionManifest;
  private modLoaders: ModLoaderVersionsMap = {
    fabric: ['1.21', '1.20.6', '1.20.4', '1.20.2', '1.20.1', '1.19.4', '1.19.2', '1.18.2', '1.17.1', '1.16.5'],
    forge: ['1.20.4', '1.20.2', '1.20.1', '1.19.4', '1.19.2', '1.18.2', '1.16.5', '1.12.2', '1.8.9', '1.7.10'],
    neoforge: ['1.21.1', '1.20.6', '1.20.4', '1.20.2'],
    quilt: ['1.20.4', '1.20.2', '1.20.1', '1.19.4', '1.19.2', '1.18.2'],
  };

  public constructor(customCacheDir?: string) {
    const baseDir = customCacheDir || StorageService.shared.launcherDataDir;
    this.cacheDir = path.join(baseDir, 'versions_metadata');
    this.manifestFile = path.join(baseDir, 'manifest_v2.json');
    fs.mkdirSync(this.cacheDir, { recursive: true });
    this.manifest = this.loadCachedOrFallbackManifest();
  }

  public static get shared(): ManifestService {
    if (!ManifestService.instance) {
      ManifestService.instance = new ManifestService();
    }
    return ManifestService.instance;
  }

  public getManifest(): VersionManifest {
    return this.manifest;
  }

  public getModLoaderVersions(): ModLoaderVersionsMap {
    return this.modLoaders;
  }

  public async refreshAll(): Promise<{
    manifest: VersionManifest;
    modLoaders: ModLoaderVersionsMap;
  }> {
    const [manifest] = await Promise.all([
      this.fetchManifest(),
      this.refreshModLoaders(),
    ]);
    return { manifest, modLoaders: this.modLoaders };
  }

  public async fetchManifest(): Promise<VersionManifest> {
    try {
      const resp = await fetch(MANIFEST_URL, {
        headers: { 'User-Agent': 'MCLegacy/1.6.89' },
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as VersionManifest;
      if (data && Array.isArray(data.versions) && data.versions.length > 0) {
        this.manifest = data;
        fs.writeFileSync(this.manifestFile, JSON.stringify(data), 'utf-8');
        LauncherLogger.shared.log(
          `Fetched Mojang version manifest: ${data.versions.length} versions (Latest: ${data.latest.release})`,
          'INFO'
        );
        return data;
      }
    } catch (err: any) {
      LauncherLogger.shared.log(
        `Using cached/offline version manifest (${err?.message || 'offline'})`,
        'WARN'
      );
    }
    return this.manifest;
  }

  public async refreshModLoaders(): Promise<ModLoaderVersionsMap> {
    const [fabric, forge, neoforge, quilt] = await Promise.all([
      this.fetchFabricSupportedVersions(),
      this.fetchForgeSupportedVersions(),
      this.fetchNeoForgeSupportedVersions(),
      this.fetchQuiltSupportedVersions(),
    ]);
    this.modLoaders = { fabric, forge, neoforge, quilt };
    return this.modLoaders;
  }

  private async fetchFabricSupportedVersions(): Promise<string[]> {
    try {
      const resp = await fetch('https://meta.fabricmc.net/v2/versions/game', {
        headers: { 'User-Agent': 'MCLegacy/1.6.89' },
      });
      if (!resp.ok) return this.modLoaders.fabric;
      const list = (await resp.json()) as { version: string; stable: boolean }[];
      const stable = list.filter((x) => x.stable).map((x) => x.version);
      return stable.length > 0 ? stable : this.modLoaders.fabric;
    } catch {
      return this.modLoaders.fabric;
    }
  }

  private async fetchForgeSupportedVersions(): Promise<string[]> {
    try {
      const resp = await fetch(
        'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json',
        { headers: { 'User-Agent': 'MCLegacy/1.6.89' } }
      );
      if (!resp.ok) return this.modLoaders.forge;
      const data = (await resp.json()) as { promos: Record<string, string> };
      const set = new Set<string>();
      for (const key of Object.keys(data.promos || {})) {
        const clean = key.replace('-latest', '').replace('-recommended', '');
        if (clean.includes('.')) set.add(clean);
      }
      const sorted = Array.from(set).sort((a, b) => this.compareVersionsDesc(a, b));
      return sorted.length > 0 ? sorted : this.modLoaders.forge;
    } catch {
      return this.modLoaders.forge;
    }
  }

  private async fetchNeoForgeSupportedVersions(): Promise<string[]> {
    try {
      const resp = await fetch(
        'https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml',
        { headers: { 'User-Agent': 'MCLegacy/1.6.89' } }
      );
      if (!resp.ok) return this.modLoaders.neoforge;
      const xml = await resp.text();
      const set = new Set<string>();
      const regex = /<version>([0-9]+\.[0-9]+)/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(xml)) !== null) {
        const parts = match[1].split('.');
        if (parts.length >= 2) {
          set.add(`1.${parts[0]}.${parts[1]}`);
        }
      }
      const sorted = Array.from(set).sort((a, b) => this.compareVersionsDesc(a, b));
      return sorted.length > 0 ? sorted : this.modLoaders.neoforge;
    } catch {
      return this.modLoaders.neoforge;
    }
  }

  private async fetchQuiltSupportedVersions(): Promise<string[]> {
    try {
      const resp = await fetch('https://meta.quiltmc.org/v3/versions/game', {
        headers: { 'User-Agent': 'MCLegacy/1.6.89' },
      });
      if (!resp.ok) return this.modLoaders.quilt;
      const list = (await resp.json()) as { version: string; stable?: boolean }[];
      const stable = list.filter((x) => x.stable !== false).map((x) => x.version);
      return stable.length > 0 ? stable : this.modLoaders.quilt;
    } catch {
      return this.modLoaders.quilt;
    }
  }

  public compareVersionsDesc(v1: string, v2: string): number {
    const p1 = v1.split('.').map((x) => parseInt(x, 10) || 0);
    const p2 = v2.split('.').map((x) => parseInt(x, 10) || 0);
    const len = Math.max(p1.length, p2.length);
    for (let i = 0; i < len; i++) {
      const n1 = p1[i] ?? 0;
      const n2 = p2[i] ?? 0;
      if (n1 !== n2) return n2 - n1;
    }
    return v2.localeCompare(v1);
  }

  public resolveVersionId(rawId: string): string {
    if (rawId === 'latest-release') {
      return this.manifest?.latest?.release || '1.20.4';
    }
    if (rawId === 'latest-snapshot') {
      return this.manifest?.latest?.snapshot || '1.21';
    }
    return rawId;
  }

  public async fetchVersionDetails(rawVersionId: string): Promise<VersionDetails> {
    const concreteId = this.resolveVersionId(rawVersionId);
    const cachedPath = path.join(this.cacheDir, `${concreteId}.json`);

    if (fs.existsSync(cachedPath)) {
      try {
        const details = JSON.parse(fs.readFileSync(cachedPath, 'utf-8')) as VersionDetails;
        const hasNatives = (details.libraries || []).some(
          (l) => l.name.includes('natives-') || Boolean(l.natives)
        );
        // Older launcher builds cached plain vanilla metadata under forge-<ver>.json; never reuse that.
        const staleForge = concreteId.startsWith('forge-') && !details.inheritsFrom;
        if ((!details.inheritsFrom || details.downloads?.client) && hasNatives && !staleForge) {
          return details;
        }
      } catch {
        // Re-fetch if corrupted
      }
    }

    // Fabric Loader profile resolution
    if (concreteId.startsWith('fabric-')) {
      const gameVer = concreteId.replace('fabric-', '');
      const loaderVer = '0.15.7';
      const url = `https://meta.fabricmc.net/v2/versions/loader/${gameVer}/${loaderVer}/profile/json`;
      LauncherLogger.shared.log(`Fetching Fabric profile metadata from ${url}...`, 'INFO');
      const resp = await fetch(url, { headers: { 'User-Agent': 'MCLegacy/1.6.89' } });
      if (resp.ok) {
        const loaderDetails = (await resp.json()) as VersionDetails;
        const parentId = loaderDetails.inheritsFrom || gameVer;
        const parentDetails = await this.fetchVersionDetails(parentId);
        const merged = this.mergeDetails(parentDetails, loaderDetails);
        fs.writeFileSync(cachedPath, JSON.stringify(merged, null, 2), 'utf-8');
        return merged;
      }
    }

    // Quilt Loader profile resolution
    if (concreteId.startsWith('quilt-')) {
      const gameVer = concreteId.replace('quilt-', '');
      const loaderVer = '0.24.0';
      const url = `https://meta.quiltmc.org/v3/versions/loader/${gameVer}/${loaderVer}/profile/json`;
      LauncherLogger.shared.log(`Fetching Quilt profile metadata from ${url}...`, 'INFO');
      const resp = await fetch(url, { headers: { 'User-Agent': 'MCLegacy/1.6.89' } });
      if (resp.ok) {
        const loaderDetails = (await resp.json()) as VersionDetails;
        const parentId = loaderDetails.inheritsFrom || gameVer;
        const parentDetails = await this.fetchVersionDetails(parentId);
        const merged = this.mergeDetails(parentDetails, loaderDetails);
        fs.writeFileSync(cachedPath, JSON.stringify(merged, null, 2), 'utf-8');
        return merged;
      }
    }

    // Forge: install the loader profile from the official Forge installer and layer it on vanilla
    if (concreteId.startsWith('forge-')) {
      const gameVer = concreteId.replace('forge-', '');
      const loaderDetails = await fetchForgeVersionProfile(gameVer, path.join(this.cacheDir, 'forge'));
      const parentDetails = await this.fetchVersionDetails(loaderDetails.inheritsFrom || gameVer);
      const merged = this.mergeDetails(parentDetails, loaderDetails);
      fs.writeFileSync(cachedPath, JSON.stringify(merged, null, 2), 'utf-8');
      return merged;
    }

    // Standard Vanilla (and NeoForge fallback)
    const cleanVanillaId = concreteId.replace(/^neoforge-/, '');
    let summary = this.manifest.versions.find((v) => v.id === cleanVanillaId);
    if (!summary || !summary.url) {
      await this.fetchManifest();
      summary = this.manifest.versions.find((v) => v.id === cleanVanillaId);
    }

    if (summary && summary.url) {
      LauncherLogger.shared.log(`Fetching version metadata for ${cleanVanillaId}...`, 'INFO');
      const resp = await fetch(summary.url, { headers: { 'User-Agent': 'MCLegacy/1.6.89' } });
      if (!resp.ok) {
        throw new Error(`Failed to fetch version metadata (${resp.status})`);
      }
      const details = (await resp.json()) as VersionDetails;
      fs.writeFileSync(cachedPath, JSON.stringify(details, null, 2), 'utf-8');
      return details;
    }

    return this.createFallbackDetails(concreteId);
  }

  public mergeDetails(parent: VersionDetails, loader: VersionDetails): VersionDetails {
    const mergedJvm: ArgumentItem[] = [
      ...(parent.arguments?.jvm || []),
      ...(loader.arguments?.jvm || []),
    ];
    const mergedGame: ArgumentItem[] = [
      ...(parent.arguments?.game || []),
      ...(loader.arguments?.game || []),
    ];

    const loaderGroupArtifacts = new Set<string>();
    for (const lib of loader.libraries || []) {
      const parts = lib.name.split(':');
      if (parts.length === 3 && !lib.natives) {
        loaderGroupArtifacts.add(`${parts[0]}:${parts[1]}`);
      }
    }

    const mergedLibraries: LibraryInfo[] = [...(loader.libraries || [])];
    for (const lib of parent.libraries || []) {
      const parts = lib.name.split(':');
      const isClassifierOrNative = parts.length >= 4 || Boolean(lib.natives) || lib.name.includes('natives-');
      const ga = `${parts[0]}:${parts[1]}`;
      if (!isClassifierOrNative && loaderGroupArtifacts.has(ga)) {
        // Overridden by mod loader's newer version of the same library
        continue;
      }
      mergedLibraries.push(lib);
    }

    return {
      id: loader.id,
      type: parent.type,
      mainClass: loader.mainClass || parent.mainClass,
      javaVersion: loader.javaVersion || parent.javaVersion,
      assetIndex: parent.assetIndex,
      downloads: parent.downloads,
      libraries: mergedLibraries,
      arguments: {
        game: mergedGame.length > 0 ? mergedGame : parent.arguments?.game,
        jvm: mergedJvm.length > 0 ? mergedJvm : parent.arguments?.jvm,
      },
      minecraftArguments: loader.minecraftArguments || parent.minecraftArguments,
      releaseTime: parent.releaseTime,
      inheritsFrom: parent.id,
      jar: loader.jar,
    };
  }

  private loadCachedOrFallbackManifest(): VersionManifest {
    if (fs.existsSync(this.manifestFile)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.manifestFile, 'utf-8')) as VersionManifest;
        if (parsed && Array.isArray(parsed.versions) && parsed.versions.length > 0) {
          return parsed;
        }
      } catch {
        // Fallback below
      }
    }
    const releases = [
      '1.21.4', '1.21.3', '1.21.1', '1.21', '1.20.6', '1.20.4', '1.20.2', '1.20.1',
      '1.19.4', '1.19.2', '1.18.2', '1.17.1', '1.16.5', '1.15.2', '1.14.4', '1.13.2',
      '1.12.2', '1.11.2', '1.10.2', '1.9.4', '1.8.9', '1.8.8', '1.8', '1.7.10',
      '1.7.2', '1.6.4', '1.5.2', '1.4.7', '1.3.2', '1.2.5', '1.1', '1.0',
    ];
    const versions: MinecraftVersionSummary[] = [
      ...releases.map((id) => ({
        id,
        type: 'release' as const,
        releaseTime: '2024-01-01T00:00:00Z',
      })),
      { id: '24w14a', type: 'snapshot', releaseTime: '2024-04-01T00:00:00Z' },
      { id: 'b1.8.1', type: 'old_beta', releaseTime: '2011-09-15T00:00:00Z' },
      { id: 'b1.7.3', type: 'old_beta', releaseTime: '2011-07-08T00:00:00Z' },
      { id: 'a1.2.6', type: 'old_alpha', releaseTime: '2010-12-03T00:00:00Z' },
    ];
    return {
      latest: { release: '1.20.4', snapshot: '24w14a' },
      versions,
    };
  }

  private createFallbackDetails(versionId: string): VersionDetails {
    return {
      id: versionId,
      type: 'release',
      mainClass: 'net.minecraft.client.main.Main',
      javaVersion: {
        component: 'java-runtime',
        majorVersion: requiredJavaMajorForVersion(versionId),
      },
      libraries: [],
      minecraftArguments:
        '--username ${auth_player_name} --version ${version_name} --gameDir ${game_directory} --assetsDir ${assets_root} --assetIndex ${assets_index_name} --uuid ${auth_uuid} --accessToken ${auth_access_token} --userType ${user_type} --versionType ${version_type}',
    };
  }
}
