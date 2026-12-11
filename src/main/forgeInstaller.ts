import fs from 'fs';
import os from 'os';
import path from 'path';
import { LibraryInfo, VersionDetails } from '../shared/types';
import { mavenCoordinateToRelativePath } from './platform';
import { readZipEntry } from './zipExtractor';
import { LauncherLogger } from './logger';

const USER_AGENT = 'MCLegacy/1.6.89';
const FORGE_MAVEN = 'https://maven.minecraftforge.net/';
const MOJANG_LIBRARIES = 'https://libraries.minecraft.net/';
const PROMOTIONS_URL =
  'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const FORGE_METADATA_URL = `${FORGE_MAVEN}net/minecraftforge/forge/maven-metadata.xml`;

/** Old repository hosts used in legacy Forge profiles that no longer serve files (or only via HTTPS). */
function normalizeRepoUrl(url: string | undefined): string {
  if (!url || !url.trim()) return MOJANG_LIBRARIES;
  let u = url.trim();
  u = u.replace(/^https?:\/\/files\.minecraftforge\.net\/maven\/?/, FORGE_MAVEN);
  u = u.replace(/^http:\/\/maven\.minecraftforge\.net\/?/, FORGE_MAVEN);
  u = u.replace(/^https?:\/\/repo\.maven\.apache\.org\/maven2\/?/, 'https://repo1.maven.org/maven2/');
  u = u.replace(/^http:\/\/repo1\.maven\.org\/maven2\/?/, 'https://repo1.maven.org/maven2/');
  u = u.replace(/^http:\/\/libraries\.minecraft\.net\/?/, MOJANG_LIBRARIES);
  return u.endsWith('/') ? u : `${u}/`;
}

async function fetchOk(url: string): Promise<Response> {
  const resp = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);
  return resp;
}

/**
 * Picks the Forge build for a Minecraft version (recommended, else latest) and returns
 * the full Maven version string, e.g. "1.8.9-11.15.1.2318-1.8.9".
 */
export async function resolveForgeMavenVersion(mcVersion: string, build?: string): Promise<string> {
  let forgeBuild = build;
  if (!forgeBuild) {
    const promos = ((await (await fetchOk(PROMOTIONS_URL)).json()) as {
      promos: Record<string, string>;
    }).promos;
    forgeBuild = promos[`${mcVersion}-recommended`] || promos[`${mcVersion}-latest`];
    if (!forgeBuild) {
      throw new Error(`No Forge build is published for Minecraft ${mcVersion}`);
    }
  }

  // Some branches append a suffix (e.g. 1.8.9-11.15.1.2318-1.8.9), so look the exact name up.
  const xml = await (await fetchOk(FORGE_METADATA_URL)).text();
  const versions = Array.from(xml.matchAll(/<version>([^<]+)<\/version>/g)).map((m) => m[1]);
  const prefix = `${mcVersion}-${forgeBuild}`;
  const match =
    versions.find((v) => v === prefix) || versions.find((v) => v.startsWith(`${prefix}-`));
  if (!match) {
    throw new Error(`Forge ${forgeBuild} for Minecraft ${mcVersion} was not found on the Forge maven`);
  }
  return match;
}

/**
 * Converts a Forge profile library entry into a launcher library with an explicit download,
 * so it is fetched into libraries/ and placed on the classpath.
 */
function normalizeForgeLibrary(
  raw: LibraryInfo & { clientreq?: boolean; serverreq?: boolean; checksums?: string[] },
  forgeCoordinate: string,
  forgeMavenVersion: string,
  universalSha1?: string
): LibraryInfo | null {
  // Server-only libraries (e.g. jline in 1.8.9) are not needed on the client classpath.
  if (raw.clientreq === false) return null;

  const relPath = raw.downloads?.artifact?.path || mavenCoordinateToRelativePath(raw.name);

  if (raw.name === forgeCoordinate) {
    // The profile's forge library has no direct URL: the published file is the "-universal" jar.
    const url = `${FORGE_MAVEN}net/minecraftforge/forge/${forgeMavenVersion}/forge-${forgeMavenVersion}-universal.jar`;
    return {
      name: raw.name,
      downloads: { artifact: { path: relPath, url, sha1: universalSha1 } },
    };
  }

  const existing = raw.downloads?.artifact;
  if (existing?.url) {
    return { ...raw, downloads: { ...raw.downloads, artifact: { ...existing, path: relPath } } };
  }

  return {
    name: raw.name,
    rules: raw.rules,
    natives: raw.natives,
    downloads: {
      ...raw.downloads,
      artifact: { path: relPath, url: `${normalizeRepoUrl(raw.url)}${relPath}` },
    },
  };
}

/**
 * Downloads the Forge installer for a Minecraft version and extracts its version profile
 * (the JSON that switches the main class to LaunchWrapper with the FML tweaker).
 *
 * Supports the legacy installer format (install_profile.json with "versionInfo", MC <= 1.12.1)
 * and the spec-0 format without processors (MC 1.12.2). Installers that require processors
 * (MC 1.13+) are rejected with a clear error instead of silently launching vanilla.
 */
export async function fetchForgeVersionProfile(
  mcVersion: string,
  workDir: string = os.tmpdir()
): Promise<VersionDetails> {
  const mavenVersion = await resolveForgeMavenVersion(mcVersion);
  const installerUrl = `${FORGE_MAVEN}net/minecraftforge/forge/${mavenVersion}/forge-${mavenVersion}-installer.jar`;
  LauncherLogger.shared.log(`Fetching Forge ${mavenVersion} installer from ${installerUrl}...`, 'INFO');

  fs.mkdirSync(workDir, { recursive: true });
  const installerPath = path.join(workDir, `forge-${mavenVersion}-installer.jar`);
  const buf = Buffer.from(await (await fetchOk(installerUrl)).arrayBuffer());
  fs.writeFileSync(installerPath, buf);

  let universalSha1: string | undefined;
  try {
    const shaResp = await fetch(
      `${FORGE_MAVEN}net/minecraftforge/forge/${mavenVersion}/forge-${mavenVersion}-universal.jar.sha1`,
      { headers: { 'User-Agent': USER_AGENT } }
    );
    if (shaResp.ok) {
      const text = (await shaResp.text()).trim().split(/\s+/)[0];
      if (/^[0-9a-f]{40}$/i.test(text)) universalSha1 = text;
    }
  } catch {
    // Checksum is optional
  }

  try {
    const profileBuf = readZipEntry(installerPath, 'install_profile.json');
    if (!profileBuf) throw new Error('Forge installer has no install_profile.json');
    const profile = JSON.parse(profileBuf.toString('utf-8'));

    let versionInfo: any;
    if (profile.versionInfo) {
      versionInfo = profile.versionInfo;
    } else if (profile.json) {
      if (Array.isArray(profile.processors) && profile.processors.length > 0) {
        throw new Error(
          `Forge for Minecraft ${mcVersion} needs installer processors, which MCLegacy does not support yet`
        );
      }
      const versionBuf = readZipEntry(installerPath, String(profile.json));
      if (!versionBuf) throw new Error(`Forge installer is missing ${profile.json}`);
      versionInfo = JSON.parse(versionBuf.toString('utf-8'));
    } else {
      throw new Error('Unrecognised Forge installer format');
    }

    const forgeCoordinate = `net.minecraftforge:forge:${mavenVersion}`;
    const libraries: LibraryInfo[] = [];
    for (const lib of versionInfo.libraries || []) {
      const normalized = normalizeForgeLibrary(lib, forgeCoordinate, mavenVersion, universalSha1);
      if (normalized) libraries.push(normalized);
    }

    const details: VersionDetails = {
      id: versionInfo.id,
      type: versionInfo.type || 'release',
      mainClass: versionInfo.mainClass,
      minecraftArguments: versionInfo.minecraftArguments,
      arguments: versionInfo.arguments,
      libraries,
      inheritsFrom: versionInfo.inheritsFrom || mcVersion,
      jar: versionInfo.jar || versionInfo.inheritsFrom || mcVersion,
    };
    LauncherLogger.shared.log(
      `Forge profile ${details.id}: mainClass ${details.mainClass}, ${libraries.length} libraries`,
      'INFO'
    );
    return details;
  } finally {
    try {
      fs.unlinkSync(installerPath);
    } catch {
      // Ignore
    }
  }
}
