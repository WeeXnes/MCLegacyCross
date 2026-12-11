import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import zlib from 'zlib';
import {
  evaluateRules,
  getAdoptiumArch,
  getAdoptiumOS,
  getClasspathSeparator,
  getDefaultMinecraftDirectory,
  getLauncherDataDirectory,
  getMojangArch,
  getMojangOS,
  getNativeClassifierForLibrary,
  isModernNativeLibraryForOS,
  mavenCoordinateToRelativePath,
  requiredJavaMajorForVersion,
} from '../src/main/platform';
import { LaunchService } from '../src/main/launchService';
import { ManifestService } from '../src/main/manifestService';
import { AuthService } from '../src/main/authService';
import { DownloadService } from '../src/main/downloadService';
import { SkinService } from '../src/main/skinService';
import { extractZipArchive, readZipEntry } from '../src/main/zipExtractor';
import { AuthAccount, Installation, VersionDetails } from '../src/shared/types';

function createMinimalZipBuffer(files: Record<string, Buffer>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const compressed = zlib.deflateRawSync(content);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0, 6);
    lh.writeUInt16LE(8, 8); // Deflate
    lh.writeUInt32LE(compressed.length, 18);
    lh.writeUInt32LE(content.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);

    localParts.push(lh, nameBuf, compressed);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(compressed.length, 20);
    cd.writeUInt32LE(content.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);

    centralParts.push(cd, nameBuf);
    offset += lh.length + nameBuf.length + compressed.length;
  }

  const centralDirSize = centralParts.reduce((a, b) => a + b.length, 0);
  const count = Object.keys(files).length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(count, 8);
  eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

describe('Cross-Platform OS, Paths & Rules (Windows, Linux, macOS)', () => {
  it('maps Node platforms to Mojang & Adoptium OS identifiers accurately', () => {
    expect(getMojangOS('win32')).toBe('windows');
    expect(getMojangOS('linux')).toBe('linux');
    expect(getMojangOS('darwin')).toBe('osx');

    expect(getAdoptiumOS('win32')).toBe('windows');
    expect(getAdoptiumOS('linux')).toBe('linux');
    expect(getAdoptiumOS('darwin')).toBe('mac');

    expect(getMojangArch('x64')).toBe('x86_64');
    expect(getMojangArch('arm64')).toBe('arm64');
    expect(getAdoptiumArch('x64')).toBe('x64');
    expect(getAdoptiumArch('arm64')).toBe('aarch64');
  });

  it('uses semicolon classpath separator on Windows and colon on Linux/macOS', () => {
    expect(getClasspathSeparator('win32')).toBe(';');
    expect(getClasspathSeparator('linux')).toBe(':');
    expect(getClasspathSeparator('darwin')).toBe(':');
  });

  it('resolves platform-native default .minecraft and MCLegacy directories', () => {
    const winMc = getDefaultMinecraftDirectory('win32', 'C:\\Users\\Steve', {
      APPDATA: 'C:\\Users\\Steve\\AppData\\Roaming',
    });
    expect(winMc).toContain('AppData');
    expect(winMc).toContain('.minecraft');

    const linuxMc = getDefaultMinecraftDirectory('linux', '/home/steve', {});
    expect(linuxMc).toBe(path.join('/home/steve', '.minecraft'));

    const macMc = getDefaultMinecraftDirectory('darwin', '/Users/steve', {});
    expect(macMc).toBe(
      path.join('/Users/steve', 'Library', 'Application Support', 'minecraft')
    );

    const linuxLauncher = getLauncherDataDirectory('linux', '/home/steve', {});
    expect(linuxLauncher).toBe(
      path.join('/home/steve', '.local', 'share', 'MCLegacy')
    );
  });

  it('evaluates OS and architecture library rules across Windows, Linux, and macOS', () => {
    const macOnlyRule = [{ action: 'allow' as const, os: { name: 'osx' } }];
    expect(evaluateRules(macOnlyRule, 'osx', 'x86_64')).toBe(true);
    expect(evaluateRules(macOnlyRule, 'windows', 'x86_64')).toBe(false);
    expect(evaluateRules(macOnlyRule, 'linux', 'x86_64')).toBe(false);

    const notMacRule = [
      { action: 'allow' as const },
      { action: 'disallow' as const, os: { name: 'osx' } },
    ];
    expect(evaluateRules(notMacRule, 'windows', 'x86_64')).toBe(true);
    expect(evaluateRules(notMacRule, 'linux', 'x86_64')).toBe(true);
    expect(evaluateRules(notMacRule, 'osx', 'x86_64')).toBe(false);
  });

  it('resolves native classifiers and modern LWJGL 3 native artifacts for Windows, Linux, and macOS', () => {
    const lib = {
      name: 'org.lwjgl.lwjgl:lwjgl-platform:2.9.2',
      natives: {
        windows: 'natives-windows-${arch}',
        linux: 'natives-linux',
        osx: 'natives-osx',
      },
    };
    expect(getNativeClassifierForLibrary(lib, 'windows', 'x86_64')).toBe(
      'natives-windows-64'
    );
    expect(getNativeClassifierForLibrary(lib, 'windows', 'x86')).toBe(
      'natives-windows-32'
    );
    expect(getNativeClassifierForLibrary(lib, 'linux', 'x86_64')).toBe(
      'natives-linux'
    );
    expect(getNativeClassifierForLibrary(lib, 'osx', 'x86_64')).toBe(
      'natives-osx'
    );

    expect(
      isModernNativeLibraryForOS(
        'org.lwjgl:lwjgl:3.3.2:natives-windows',
        'windows',
        'x86_64'
      )
    ).toBe(true);
    expect(
      isModernNativeLibraryForOS(
        'org.lwjgl:lwjgl:3.3.2:natives-linux',
        'linux',
        'x86_64'
      )
    ).toBe(true);
    expect(
      isModernNativeLibraryForOS(
        'org.lwjgl:lwjgl:3.3.2:natives-macos-arm64',
        'osx',
        'arm64'
      )
    ).toBe(true);
  });

  it('calculates required Java major version for historical, modern, and modded versions', () => {
    expect(requiredJavaMajorForVersion('1.8.8')).toBe(8);
    expect(requiredJavaMajorForVersion('1.12.2')).toBe(8);
    expect(requiredJavaMajorForVersion('1.16.5')).toBe(8);
    expect(requiredJavaMajorForVersion('1.17.1')).toBe(17);
    expect(requiredJavaMajorForVersion('1.20.1')).toBe(17);
    expect(requiredJavaMajorForVersion('fabric-1.20.1')).toBe(17);
    expect(requiredJavaMajorForVersion('1.20.4')).toBe(17);
    expect(requiredJavaMajorForVersion('1.20.5')).toBe(21);
    expect(requiredJavaMajorForVersion('1.21.4')).toBe(21);
  });

  it('constructs valid launch arguments for Windows, Linux, and macOS (LWJGL 2 & LWJGL 3)', () => {
    const inst: Installation = {
      id: 'test-188',
      name: '1.8.8',
      versionId: '1.8.8',
      minMemoryMB: 1024,
      maxMemoryMB: 2048,
      resolutionWidth: 854,
      resolutionHeight: 480,
      customResolution: false,
      fullScreen: false,
      modLoader: 'vanilla',
      enableSnapshots: false,
      enableBeta: false,
      enableAlpha: false,
      askCrashAssistance: true,
      enableLauncherVisibility: false,
      launcherVisibility: 'Close launcher when game starts',
      createdDate: '',
      lastUsedDate: '',
    };

    const details188: VersionDetails = {
      id: '1.8.8',
      type: 'release',
      mainClass: 'net.minecraft.client.main.Main',
      libraries: [
        { name: 'org.lwjgl.lwjgl:lwjgl:2.9.2' },
        { name: 'com.mojang:netty:1.8.8' },
      ],
      minecraftArguments:
        '--username ${auth_player_name} --version ${version_name} --gameDir ${game_directory}',
    };

    const account: AuthAccount = {
      id: 'offline-steve',
      username: 'Steve',
      uuid: '12345678-1234-1234-1234-1234567890ab',
      type: 'offline',
      accessToken: '0',
    };

    const tmpGameDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mclegacy-test-'));

    // 1. Windows launch args
    const winArgs = LaunchService.shared.buildLaunchArguments(
      inst,
      details188,
      account,
      tmpGameDir,
      'win32',
      'x64'
    );
    const winCpIdx = winArgs.indexOf('-cp');
    expect(winCpIdx).toBeGreaterThan(-1);
    expect(winArgs[winCpIdx + 1]).toContain(';');
    expect(
      winArgs.some((a) => a.startsWith('-XX:HeapDumpPath=MojangTricksIntelDrivers'))
    ).toBe(true);

    // 2. Linux launch args
    const linuxArgs = LaunchService.shared.buildLaunchArguments(
      inst,
      details188,
      account,
      tmpGameDir,
      'linux',
      'x64'
    );
    const linuxCpIdx = linuxArgs.indexOf('-cp');
    expect(linuxArgs[linuxCpIdx + 1]).toContain(':');
    expect(linuxArgs).not.toContain('-XstartOnFirstThread');

    // 3. macOS LWJGL 2 (1.8.8) launch args: must include -Xdock:name=Minecraft and NOT -XstartOnFirstThread
    const macArgs = LaunchService.shared.buildLaunchArguments(
      inst,
      details188,
      account,
      tmpGameDir,
      'darwin',
      'x64'
    );
    expect(macArgs).toContain('-Xdock:name=Minecraft');
    expect(macArgs).not.toContain('-XstartOnFirstThread');

    fs.rmSync(tmpGameDir, { recursive: true, force: true });
  });

  it('merges parent vanilla metadata with Fabric/Quilt loader metadata via inheritsFrom', () => {
    const parent: VersionDetails = {
      id: '1.20.1',
      type: 'release',
      mainClass: 'net.minecraft.client.main.Main',
      downloads: {
        client: {
          url: 'https://piston-data.mojang.com/v1/objects/client.jar',
          sha1: 'abc',
          size: 1000,
        },
      },
      assetIndex: {
        id: '5',
        url: 'https://piston-meta.mojang.com/v1/packages/5.json',
      },
      libraries: [
        { name: 'org.lwjgl:lwjgl:3.3.1' },
        {
          name: 'org.lwjgl:lwjgl:3.3.1:natives-macos',
          rules: [{ action: 'allow', os: { name: 'osx' } }],
        },
        {
          name: 'org.lwjgl:lwjgl:3.3.1:natives-windows',
          rules: [{ action: 'allow', os: { name: 'windows' } }],
        },
        {
          name: 'org.lwjgl:lwjgl:3.3.1:natives-linux',
          rules: [{ action: 'allow', os: { name: 'linux' } }],
        },
        { name: 'org.ow2.asm:asm:9.3' },
      ],
    };

    const fabricLoader: VersionDetails = {
      id: 'fabric-loader-0.15.7-1.20.1',
      type: 'release',
      mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
      inheritsFrom: '1.20.1',
      libraries: [
        { name: 'net.fabricmc:fabric-loader:0.15.7' },
        { name: 'org.ow2.asm:asm:9.6' },
      ],
    };

    const merged = ManifestService.shared.mergeDetails(parent, fabricLoader);
    expect(merged.mainClass).toBe('net.fabricmc.loader.impl.launch.knot.KnotClient');
    expect(merged.inheritsFrom).toBe('1.20.1');
    expect(merged.downloads?.client?.url).toBe(
      'https://piston-data.mojang.com/v1/objects/client.jar'
    );
    expect(merged.assetIndex?.id).toBe('5');
    // Preserves all LWJGL native classifier entries while overriding asm 9.3 with 9.6
    expect(
      merged.libraries.some((l) => l.name === 'org.lwjgl:lwjgl:3.3.1:natives-macos')
    ).toBe(true);
    expect(
      merged.libraries.some((l) => l.name === 'org.lwjgl:lwjgl:3.3.1:natives-windows')
    ).toBe(true);
    expect(
      merged.libraries.some((l) => l.name === 'org.lwjgl:lwjgl:3.3.1:natives-linux')
    ).toBe(true);
    expect(merged.libraries.some((l) => l.name === 'org.ow2.asm:asm:9.6')).toBe(
      true
    );
    expect(merged.libraries.some((l) => l.name === 'org.ow2.asm:asm:9.3')).toBe(
      false
    );
    expect(mavenCoordinateToRelativePath('net.fabricmc:fabric-loader:0.15.7')).toBe(
      'net/fabricmc/fabric-loader/0.15.7/fabric-loader-0.15.7.jar'
    );
  });

  it('layers a legacy Forge profile on vanilla 1.8.9 with LaunchWrapper first and the vanilla jar last', () => {
    const vanilla: VersionDetails = {
      id: '1.8.9',
      type: 'release',
      mainClass: 'net.minecraft.client.main.Main',
      downloads: { client: { url: 'https://example.invalid/client.jar' } },
      libraries: [{ name: 'com.google.guava:guava:17.0' }, { name: 'org.lwjgl.lwjgl:lwjgl:2.9.4-nightly-20150209' }],
      minecraftArguments: '--username ${auth_player_name}',
    };
    const forge: VersionDetails = {
      id: '1.8.9-forge1.8.9-11.15.1.2318-1.8.9',
      type: 'release',
      mainClass: 'net.minecraft.launchwrapper.Launch',
      inheritsFrom: '1.8.9',
      jar: '1.8.9',
      libraries: [
        { name: 'net.minecraftforge:forge:1.8.9-11.15.1.2318-1.8.9' },
        { name: 'net.minecraft:launchwrapper:1.12' },
        { name: 'com.google.guava:guava:17.0' },
      ],
      minecraftArguments:
        '--username ${auth_player_name} --tweakClass net.minecraftforge.fml.common.launcher.FMLTweaker',
    };

    const merged = ManifestService.shared.mergeDetails(vanilla, forge);
    expect(merged.mainClass).toBe('net.minecraft.launchwrapper.Launch');
    expect(merged.minecraftArguments).toContain('--tweakClass net.minecraftforge.fml.common.launcher.FMLTweaker');
    expect(merged.jar).toBe('1.8.9');

    const gameDir = path.join(os.tmpdir(), 'mclegacy-forge-cp');
    const cp = LaunchService.shared.buildClasspath(merged, gameDir, 'linux', 'x64').split(':');
    expect(cp[0]).toContain('forge-1.8.9-11.15.1.2318-1.8.9.jar');
    expect(cp[1]).toContain('launchwrapper-1.12.jar');
    expect(cp[cp.length - 1]).toBe(path.join(gameDir, 'versions', '1.8.9', '1.8.9.jar'));
    expect(cp.filter((e) => e.includes(`${path.sep}versions${path.sep}`))).toHaveLength(1);
  });

  it('reads a single entry from a ZIP archive', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mclegacy-zip-'));
    const zipPath = path.join(tmpDir, 'installer.jar');
    fs.writeFileSync(
      zipPath,
      createMinimalZipBuffer({ 'install_profile.json': Buffer.from('{"versionInfo":{}}') })
    );
    expect(readZipEntry(zipPath, 'install_profile.json')?.toString()).toBe('{"versionInfo":{}}');
    expect(readZipEntry(zipPath, 'missing.json')).toBeNull();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('extracts native libraries from JAR/ZIP archives and skips META-INF', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mclegacy-zip-'));
    const zipPath = path.join(tmpDir, 'test-natives.jar');
    const outDir = path.join(tmpDir, 'natives');

    const zipBuf = createMinimalZipBuffer({
      'lwjgl64.dll': Buffer.from('windows-dll-binary'),
      'liblwjgl.so': Buffer.from('linux-so-binary'),
      'liblwjgl.dylib': Buffer.from('macos-dylib-binary'),
      'META-INF/MANIFEST.MF': Buffer.from('Manifest-Version: 1.0'),
    });
    fs.writeFileSync(zipPath, zipBuf);

    extractZipArchive(zipPath, outDir, { skipMetaInf: true });

    expect(fs.existsSync(path.join(outDir, 'lwjgl64.dll'))).toBe(true);
    expect(fs.existsSync(path.join(outDir, 'liblwjgl.so'))).toBe(true);
    expect(fs.existsSync(path.join(outDir, 'liblwjgl.dylib'))).toBe(true);
    expect(fs.existsSync(path.join(outDir, 'META-INF'))).toBe(false);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('requests a live Microsoft Device Code via login.live.com/oauth20_connect.srf', async () => {
    const code = await AuthService.shared.requestMicrosoftDeviceCode();
    expect(code.user_code).toBeTruthy();
    expect(code.device_code).toBeTruthy();
    expect(code.verification_uri).toContain('microsoft.com');
  });

  it('fetches and merges live fabric-1.20.1 metadata with all LWJGL 3.3.1 native libraries', async () => {
    const details = await ManifestService.shared.fetchVersionDetails('fabric-1.20.1');
    expect(details.inheritsFrom).toBe('1.20.1');
    expect(details.mainClass).toContain('KnotClient');
    const lwjglNatives = details.libraries.filter((l) => l.name.includes('natives-macos'));
    expect(lwjglNatives.length).toBeGreaterThanOrEqual(7);
  });

  it('downloads missing asset objects referenced in an asset index JSON into assets/objects/<prefix>/<hash>', async () => {
    const tmpGameDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mclegacy-assets-'));
    const indexesDir = path.join(tmpGameDir, 'assets', 'indexes');
    fs.mkdirSync(indexesDir, { recursive: true });
    const indexPath = path.join(indexesDir, '5.json');

    // Use a real Mojang asset object (panorama_0.png from 1.20.1 index 5.json)
    const testHash = 'f228a4964175f885b334033c5e5cf12bf62421d0';
    const testSize = 498983;
    fs.writeFileSync(
      indexPath,
      JSON.stringify({
        objects: {
          'minecraft/textures/gui/title/background/panorama_0.png': {
            hash: testHash,
            size: testSize,
          },
        },
      })
    );

    await DownloadService.shared.downloadAssetObjectsFromIndex(indexPath, tmpGameDir);

    const expectedObjectPath = path.join(
      tmpGameDir,
      'assets',
      'objects',
      testHash.slice(0, 2),
      testHash
    );
    expect(fs.existsSync(expectedObjectPath)).toBe(true);
    expect(fs.statSync(expectedObjectPath).size).toBe(testSize);

    fs.rmSync(tmpGameDir, { recursive: true, force: true });
  }, 15000);

  it('fetches a player skin texture by username via Mojang sessionserver API', async () => {
    const res = await SkinService.shared.fetchSkinByUsername('WeeXnes');
    expect(res.username.toLowerCase()).toBe('weexnes');
    expect(res.skinDataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(['CLASSIC', 'SLIM']).toContain(res.variant);
  }, 15000);
});
