import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { JavaRuntimeInfo } from '../shared/types';
import {
  getAdoptiumArch,
  getAdoptiumOS,
  requiredJavaMajorForVersion,
} from './platform';
import { StorageService } from './storage';
import { LauncherLogger } from './logger';
import { extractRuntimeArchive } from './zipExtractor';

export class JavaManager {
  private static instance: JavaManager;
  public readonly runtimeBaseDir: string;
  private managedRuntimes: Record<number, string> = {};
  private systemRuntimes: JavaRuntimeInfo[] = [];

  public constructor(customRuntimeDir?: string) {
    this.runtimeBaseDir =
      customRuntimeDir || path.join(StorageService.shared.launcherDataDir, 'runtime');
    fs.mkdirSync(this.runtimeBaseDir, { recursive: true });
    this.scanManagedRuntimes();
    this.scanSystemRuntimes();
  }

  public static get shared(): JavaManager {
    if (!JavaManager.instance) {
      JavaManager.instance = new JavaManager();
    }
    return JavaManager.instance;
  }

  public getManagedRuntimes(): Record<number, string> {
    this.scanManagedRuntimes();
    return { ...this.managedRuntimes };
  }

  public getSystemRuntimes(): JavaRuntimeInfo[] {
    return [...this.systemRuntimes];
  }

  public scanManagedRuntimes(): Record<number, string> {
    const found: Record<number, string> = {};
    for (const major of [8, 17, 21]) {
      const exe = this.findManagedJavaExecutable(major);
      if (exe) {
        found[major] = exe;
      }
    }
    this.managedRuntimes = found;
    return found;
  }

  public findManagedJavaExecutable(majorVersion: number): string | null {
    const dir = path.join(this.runtimeBaseDir, `java-${majorVersion}`);
    if (!fs.existsSync(dir)) return null;

    const exeName = process.platform === 'win32' ? 'java.exe' : 'java';

    // Direct candidates for Windows, Linux, and macOS
    const candidates = [
      path.join(dir, 'bin', exeName),
      path.join(dir, 'Contents', 'Home', 'bin', exeName),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }

    return this.searchRecursiveForJava(dir, exeName, 0);
  }

  private searchRecursiveForJava(dir: string, exeName: string, depth: number): string | null {
    if (depth > 4 || !fs.existsSync(dir)) return null;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isFile() && entry.name.toLowerCase() === exeName.toLowerCase()) {
          if (full.replace(/\\/g, '/').endsWith(`/bin/${entry.name}`)) {
            return full;
          }
        } else if (entry.isDirectory()) {
          const sub = this.searchRecursiveForJava(full, exeName, depth + 1);
          if (sub) return sub;
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  public scanSystemRuntimes(): JavaRuntimeInfo[] {
    const exeName = process.platform === 'win32' ? 'java.exe' : 'java';
    const candidatePaths = new Set<string>();

    // Managed runtimes first
    for (const [majorStr, exePath] of Object.entries(this.managedRuntimes)) {
      candidatePaths.add(exePath);
    }

    // JAVA_HOME environment variable
    if (process.env.JAVA_HOME) {
      candidatePaths.add(path.join(process.env.JAVA_HOME, 'bin', exeName));
    }

    if (process.platform === 'win32') {
      const programFilesDirs = [
        process.env.ProgramFiles || 'C:\\Program Files',
        process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
        process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs') : '',
      ].filter(Boolean);

      const vendorFolders = ['Java', 'Eclipse Adoptium', 'AdoptOpenJDK', 'Zulu', 'Microsoft', 'BellSoft'];
      for (const pf of programFilesDirs) {
        for (const vf of vendorFolders) {
          const base = path.join(pf, vf);
          if (fs.existsSync(base)) {
            try {
              for (const sub of fs.readdirSync(base)) {
                candidatePaths.add(path.join(base, sub, 'bin', 'java.exe'));
              }
            } catch {
              // Ignore
            }
          }
        }
      }
    } else if (process.platform === 'linux') {
      const linuxJvmDirs = ['/usr/lib/jvm', '/usr/java', '/opt/java', '/opt/jdk'];
      for (const base of linuxJvmDirs) {
        if (fs.existsSync(base)) {
          try {
            for (const sub of fs.readdirSync(base)) {
              candidatePaths.add(path.join(base, sub, 'bin', 'java'));
            }
          } catch {
            // Ignore
          }
        }
      }
      if (fs.existsSync('/usr/bin/java')) {
        candidatePaths.add('/usr/bin/java');
      }
    } else if (process.platform === 'darwin') {
      const macDirs = [
        '/Library/Java/JavaVirtualMachines',
        path.join(process.env.HOME || '', 'Library/Java/JavaVirtualMachines'),
      ];
      for (const base of macDirs) {
        if (fs.existsSync(base)) {
          try {
            for (const sub of fs.readdirSync(base)) {
              candidatePaths.add(path.join(base, sub, 'Contents', 'Home', 'bin', 'java'));
            }
          } catch {
            // Ignore
          }
        }
      }
      for (const brewBase of ['/opt/homebrew/opt', '/usr/local/opt']) {
        if (fs.existsSync(brewBase)) {
          try {
            for (const sub of fs.readdirSync(brewBase)) {
              if (sub.startsWith('openjdk')) {
                candidatePaths.add(path.join(brewBase, sub, 'bin', 'java'));
                candidatePaths.add(path.join(brewBase, sub, 'libexec', 'openjdk.jdk', 'Contents', 'Home', 'bin', 'java'));
              }
            }
          } catch {
            // Ignore
          }
        }
      }
    }

    const discovered: JavaRuntimeInfo[] = [];
    for (const candidate of candidatePaths) {
      // Never use macOS browser JavaAppletPlugin
      if (candidate.includes('JavaAppletPlugin')) continue;
      const probed = this.probeJavaExecutable(candidate);
      if (probed) {
        discovered.push(probed);
      }
    }

    discovered.sort((a, b) => b.majorVersion - a.majorVersion);
    this.systemRuntimes = discovered;
    return discovered;
  }

  public probeJavaExecutable(exePath: string): JavaRuntimeInfo | null {
    if (!fs.existsSync(exePath)) return null;
    try {
      let output = '';
      try {
        output = execFileSync(exePath, ['-version'], {
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 4000,
        });
      } catch (err: any) {
        output = `${err?.stdout || ''}\n${err?.stderr || ''}`;
      }
      if (!output || output.includes('Unable to locate a Java Runtime')) {
        return null;
      }
      const parsed = this.parseJavaVersionString(output);
      const isManaged = exePath.startsWith(this.runtimeBaseDir);
      return {
        path: exePath,
        versionString: parsed.fullVersion,
        majorVersion: parsed.major,
        vendor: parsed.vendor,
        isManaged,
      };
    } catch {
      return null;
    }
  }

  public parseJavaVersionString(output: string): {
    major: number;
    fullVersion: string;
    vendor: string;
  } {
    let vendor = 'OpenJDK';
    if (output.includes('Temurin') || output.includes('Adoptium')) vendor = 'Eclipse Temurin';
    else if (output.includes('Zulu')) vendor = 'Azul Zulu';
    else if (output.includes('Corretto')) vendor = 'Amazon Corretto';
    else if (output.includes('Oracle') || output.includes('Java(TM)')) vendor = 'Oracle Java';

    const match = output.match(/version "([^"]+)"/);
    if (match) {
      const full = match[1];
      const parts = full.split('.');
      const first = parseInt(parts[0], 10);
      if (first === 1 && parts.length > 1) {
        return { major: parseInt(parts[1], 10) || 8, fullVersion: full, vendor };
      }
      if (!isNaN(first)) {
        return { major: first, fullVersion: full, vendor };
      }
    }
    return { major: 17, fullVersion: 'Unknown', vendor };
  }

  public async ensureRuntime(
    majorVersion: number,
    onProgress?: (fraction: number, status: string) => void
  ): Promise<string> {
    const existing = this.findManagedJavaExecutable(majorVersion);
    if (existing) {
      return existing;
    }

    onProgress?.(0.05, `Querying Adoptium API for Java ${majorVersion}...`);
    const adoptOS = getAdoptiumOS();
    let adoptArch = getAdoptiumArch();

    // Java 8 on macOS arm64 falls back to x64 (Rosetta) on Adoptium
    if (majorVersion === 8 && adoptOS === 'mac' && adoptArch === 'aarch64') {
      adoptArch = 'x64';
    }

    const apiURL = `https://api.adoptium.net/v3/assets/latest/${majorVersion}/hotspot?architecture=${adoptArch}&image_type=jre&os=${adoptOS}&vendor=eclipse`;
    LauncherLogger.shared.log(
      `Fetching Adoptium JRE ${majorVersion} metadata for ${adoptOS}/${adoptArch}...`,
      'INFO'
    );

    const metaResp = await fetch(apiURL, {
      headers: { 'User-Agent': 'MCLegacy/1.6.89' },
    });
    if (!metaResp.ok) {
      throw new Error(`Adoptium API returned HTTP ${metaResp.status} for Java ${majorVersion}`);
    }

    const assets = (await metaResp.json()) as {
      binary?: { package?: { link?: string; name?: string } };
    }[];
    const pkg = assets?.[0]?.binary?.package;
    if (!pkg?.link) {
      throw new Error(`No JRE binary package found for Java ${majorVersion} on ${adoptOS}/${adoptArch}`);
    }

    const archiveExt = pkg.name?.endsWith('.zip') || adoptOS === 'windows' ? '.zip' : '.tar.gz';
    const tempArchive = path.join(this.runtimeBaseDir, `java-${majorVersion}-download${archiveExt}`);

    onProgress?.(0.2, `Downloading Java ${majorVersion} (${pkg.name || 'JRE'})...`);
    LauncherLogger.shared.log(`Downloading Java ${majorVersion} from ${pkg.link}...`, 'INFO');

    const dlResp = await fetch(pkg.link, {
      headers: { 'User-Agent': 'MCLegacy/1.6.89' },
    });
    if (!dlResp.ok) {
      throw new Error(`Failed to download Java ${majorVersion} archive (HTTP ${dlResp.status})`);
    }
    const arrayBuf = await dlResp.arrayBuffer();
    fs.writeFileSync(tempArchive, Buffer.from(arrayBuf));

    onProgress?.(0.75, `Extracting Java ${majorVersion} runtime...`);
    const targetDir = path.join(this.runtimeBaseDir, `java-${majorVersion}`);
    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
    fs.mkdirSync(targetDir, { recursive: true });

    extractRuntimeArchive(tempArchive, targetDir);
    try {
      fs.unlinkSync(tempArchive);
    } catch {
      // Ignore cleanup error
    }

    this.scanManagedRuntimes();
    const installedExe = this.findManagedJavaExecutable(majorVersion);
    if (!installedExe) {
      throw new Error(`Java ${majorVersion} extracted, but binary was not found in ${targetDir}`);
    }

    if (process.platform !== 'win32') {
      try {
        fs.chmodSync(installedExe, 0o755);
      } catch {
        // Ignore
      }
    }

    onProgress?.(1.0, `Java ${majorVersion} ready`);
    LauncherLogger.shared.log(`Managed Java ${majorVersion} installed at ${installedExe}`, 'INFO');
    return installedExe;
  }

  public deleteRuntime(majorVersion: number): Record<number, string> {
    const targetDir = path.join(this.runtimeBaseDir, `java-${majorVersion}`);
    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true });
      LauncherLogger.shared.log(`Deleted managed Java ${majorVersion} runtime`, 'INFO');
    }
    return this.scanManagedRuntimes();
  }

  public getDefaultJavaExecutablePath(forVersionId: string = '1.20.4'): string {
    const reqMajor = requiredJavaMajorForVersion(forVersionId);
    const managed = this.findManagedJavaExecutable(reqMajor);
    if (managed) return managed;

    const matchingSystem = this.systemRuntimes.find((r) => r.majorVersion === reqMajor);
    if (matchingSystem) return matchingSystem.path;

    return process.platform === 'win32'
      ? 'C:\\Program Files\\Java\\jre8\\bin\\javaw.exe'
      : '/usr/bin/java';
  }
}
