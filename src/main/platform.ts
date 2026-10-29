import os from 'os';
import path from 'path';
import { LibraryInfo, Rule, ArgumentItem } from '../shared/types';

export type MojangOS = 'windows' | 'linux' | 'osx';

export function getMojangOS(platform: NodeJS.Platform = process.platform): MojangOS {
  if (platform === 'win32') return 'windows';
  if (platform === 'darwin') return 'osx';
  return 'linux';
}

export function getMojangArch(arch: string = process.arch): string {
  if (arch === 'arm64') return 'arm64';
  if (arch === 'ia32') return 'x86';
  return 'x86_64';
}

export function getAdoptiumOS(platform: NodeJS.Platform = process.platform): 'windows' | 'linux' | 'mac' {
  if (platform === 'win32') return 'windows';
  if (platform === 'darwin') return 'mac';
  return 'linux';
}

export function getAdoptiumArch(arch: string = process.arch): 'x64' | 'aarch64' {
  if (arch === 'arm64') return 'aarch64';
  return 'x64';
}

export function getClasspathSeparator(platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? ';' : ':';
}

export function getDefaultMinecraftDirectory(
  platform: NodeJS.Platform = process.platform,
  homedir: string = os.homedir(),
  env: NodeJS.ProcessEnv = process.env
): string {
  if (platform === 'win32') {
    const appData = env.APPDATA || path.join(homedir, 'AppData', 'Roaming');
    return path.join(appData, '.minecraft');
  }
  if (platform === 'darwin') {
    return path.join(homedir, 'Library', 'Application Support', 'minecraft');
  }
  return path.join(homedir, '.minecraft');
}

export function getLauncherDataDirectory(
  platform: NodeJS.Platform = process.platform,
  homedir: string = os.homedir(),
  env: NodeJS.ProcessEnv = process.env
): string {
  if (platform === 'win32') {
    const appData = env.APPDATA || path.join(homedir, 'AppData', 'Roaming');
    return path.join(appData, 'MCLegacy');
  }
  if (platform === 'darwin') {
    return path.join(homedir, 'Library', 'Application Support', 'MCLegacy');
  }
  const xdgData = env.XDG_DATA_HOME || path.join(homedir, '.local', 'share');
  return path.join(xdgData, 'MCLegacy');
}

export function evaluateRules(
  rules: Rule[] | undefined,
  mojangOS: MojangOS = getMojangOS(),
  mojangArch: string = getMojangArch()
): boolean {
  if (!rules || rules.length === 0) return true;

  let allowed = false;
  for (const rule of rules) {
    if (rule.features) {
      // Skip feature-specific rules like is_demo_user or has_custom_resolution
      continue;
    }
    let matches = true;
    if (rule.os) {
      if (rule.os.name) {
        const ruleOS = rule.os.name.toLowerCase();
        if (ruleOS === 'macos') {
          matches = mojangOS === 'osx';
        } else {
          matches = ruleOS === mojangOS;
        }
      }
      if (matches && rule.os.arch) {
        const ruleArch = rule.os.arch.toLowerCase();
        if (ruleArch === 'x86') {
          matches = mojangArch === 'x86';
        } else if (ruleArch === 'x64' || ruleArch === 'x86_64' || ruleArch === 'amd64') {
          matches = mojangArch === 'x86_64';
        } else if (ruleArch === 'arm64' || ruleArch === 'aarch64') {
          matches = mojangArch === 'arm64';
        }
      }
    }
    if (matches) {
      allowed = rule.action === 'allow';
    }
  }
  return allowed;
}

export function resolveArgumentItem(
  item: ArgumentItem,
  mojangOS: MojangOS = getMojangOS(),
  mojangArch: string = getMojangArch()
): string[] {
  if (typeof item === 'string') {
    return [item];
  }
  if (!evaluateRules(item.rules, mojangOS, mojangArch)) {
    return [];
  }
  if (Array.isArray(item.value)) {
    return item.value;
  }
  return [item.value];
}

export function getNativeClassifierForLibrary(
  lib: LibraryInfo,
  mojangOS: MojangOS = getMojangOS(),
  mojangArch: string = getMojangArch()
): string | null {
  if (!lib.natives) return null;
  let template = lib.natives[mojangOS];
  if (!template && mojangOS === 'osx') {
    template = lib.natives['macos'];
  }
  if (!template) return null;
  const bits = mojangArch === 'x86' ? '32' : '64';
  return template.replace('${arch}', bits);
}

export function isModernNativeLibraryForOS(
  libName: string,
  mojangOS: MojangOS = getMojangOS(),
  mojangArch: string = getMojangArch()
): boolean {
  const lower = libName.toLowerCase();
  if (!lower.includes('natives-')) return false;

  if (mojangOS === 'windows') {
    if (mojangArch === 'arm64') return lower.includes('natives-windows-arm64');
    if (mojangArch === 'x86') return lower.includes('natives-windows-x86');
    return lower.includes('natives-windows') && !lower.includes('arm64') && !lower.includes('x86');
  }

  if (mojangOS === 'osx') {
    if (mojangArch === 'arm64') {
      return lower.includes('natives-macos-arm64') || lower.includes('natives-osx-arm64') || lower.includes('natives-macos');
    }
    return (lower.includes('natives-macos') || lower.includes('natives-osx')) && !lower.includes('arm64');
  }

  if (mojangOS === 'linux') {
    if (mojangArch === 'arm64') return lower.includes('natives-linux-arm64') || lower.includes('natives-linux-aarch64');
    return lower.includes('natives-linux') && !lower.includes('arm64') && !lower.includes('aarch64');
  }

  return false;
}

export function mavenCoordinateToRelativePath(coordinate: string): string {
  const parts = coordinate.split(':');
  if (parts.length < 3) {
    return coordinate.replace(/:/g, '/') + '.jar';
  }
  const group = parts[0].replace(/\./g, '/');
  const artifact = parts[1];
  const version = parts[2];
  const classifier = parts.length >= 4 ? `-${parts[3]}` : '';
  return `${group}/${artifact}/${version}/${artifact}-${version}${classifier}.jar`;
}

export function requiredJavaMajorForVersion(versionId: string): number {
  const clean = versionId
    .replace(/^(fabric-|forge-|neoforge-|quilt-)/, '')
    .toLowerCase();

  if (clean === 'latest-release' || clean === 'latest-snapshot') {
    return 21;
  }
  if (clean.startsWith('b1.') || clean.startsWith('a1.') || clean.startsWith('c0.')) {
    return 8;
  }
  // Snapshot format e.g. 24w14a
  const snapMatch = clean.match(/^(\d{2})w(\d{2})/);
  if (snapMatch) {
    const year = parseInt(snapMatch[1], 10);
    if (year >= 24) return 21;
    if (year >= 21) return 17;
    return 8;
  }

  const parts = clean.split('.').map((p) => parseInt(p, 10));
  if (parts.length >= 2 && parts[0] === 1) {
    const minor = parts[1];
    const patch = parts.length >= 3 && !isNaN(parts[2]) ? parts[2] : 0;
    if (minor > 20 || (minor === 20 && patch >= 5)) {
      return 21;
    }
    if (minor >= 17) {
      return 17;
    }
    return 8;
  }
  return 8;
}
