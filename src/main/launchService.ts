import fs from 'fs';
import path from 'path';
import { ChildProcess, spawn } from 'child_process';
import {
  AuthAccount,
  DownloadProgress,
  Installation,
  LaunchState,
  VersionDetails,
} from '../shared/types';
import {
  evaluateRules,
  getClasspathSeparator,
  getMojangArch,
  getMojangOS,
  mavenCoordinateToRelativePath,
  requiredJavaMajorForVersion,
  resolveArgumentItem,
} from './platform';
import { ManifestService } from './manifestService';
import { JavaManager } from './javaManager';
import { DownloadService } from './downloadService';
import { StorageService } from './storage';
import { LauncherLogger } from './logger';

type StateListener = (state: LaunchState) => void;
type ProgressListener = (progress: DownloadProgress | null) => void;

export class LaunchService {
  private static instance: LaunchService;
  private state: LaunchState = { status: 'idle' };
  private activeProcess: ChildProcess | null = null;
  private stateListeners: Set<StateListener> = new Set();
  private progressListeners: Set<ProgressListener> = new Set();

  public static get shared(): LaunchService {
    if (!LaunchService.instance) {
      LaunchService.instance = new LaunchService();
    }
    return LaunchService.instance;
  }

  public getState(): LaunchState {
    return this.state;
  }

  public onStateChange(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  public onProgressChange(listener: ProgressListener): () => void {
    this.progressListeners.add(listener);
    return () => this.progressListeners.delete(listener);
  }

  private setState(newState: LaunchState): void {
    this.state = newState;
    for (const l of this.stateListeners) {
      try {
        l(newState);
      } catch {
        // Ignore
      }
    }
  }

  private emitProgress(progress: DownloadProgress | null): void {
    for (const l of this.progressListeners) {
      try {
        l(progress);
      } catch {
        // Ignore
      }
    }
  }

  public buildClasspath(
    details: VersionDetails,
    gameDir: string,
    platform: NodeJS.Platform = process.platform,
    arch: string = process.arch
  ): string {
    const mojangOS = getMojangOS(platform);
    const mojangArch = getMojangArch(arch);
    const sep = getClasspathSeparator(platform);
    const librariesDir = path.join(gameDir, 'libraries');
    const cpEntries: string[] = [];

    for (const lib of details.libraries || []) {
      if (!evaluateRules(lib.rules, mojangOS, mojangArch)) {
        continue;
      }
      const relPath =
        lib.downloads?.artifact?.path || mavenCoordinateToRelativePath(lib.name);
      const fullPath = path.join(librariesDir, ...relPath.split('/'));
      if (!cpEntries.includes(fullPath)) {
        cpEntries.push(fullPath);
      }
    }

    const jarId = details.jar || details.id;
    const clientJar = path.join(gameDir, 'versions', jarId, `${jarId}.jar`);
    cpEntries.push(clientJar);

    if (details.inheritsFrom) {
      const parentJar = path.join(
        gameDir,
        'versions',
        details.inheritsFrom,
        `${details.inheritsFrom}.jar`
      );
      if (fs.existsSync(parentJar) && !cpEntries.includes(parentJar)) {
        cpEntries.push(parentJar);
      }
    }

    return cpEntries.join(sep);
  }

  public buildLaunchArguments(
    installation: Installation,
    details: VersionDetails,
    account: AuthAccount,
    gameDir: string,
    platform: NodeJS.Platform = process.platform,
    arch: string = process.arch
  ): string[] {
    const args: string[] = [];
    const mojangOS = getMojangOS(platform);
    const mojangArch = getMojangArch(arch);
    const sep = getClasspathSeparator(platform);

    const minRam = Math.max(installation.minMemoryMB || 1024, 512);
    const maxRam = Math.max(installation.maxMemoryMB || 2048, minRam);
    args.push(`-Xms${minRam}M`);
    args.push(`-Xmx${maxRam}M`);

    if (installation.jvmArguments && installation.jvmArguments.trim().length > 0) {
      const customTokens = installation.jvmArguments
        .trim()
        .split(/\s+/)
        .filter((t) => !t.startsWith('-Xms') && !t.startsWith('-Xmx'));
      args.push(...customTokens);
    }

    const nativesDir = path.join(gameDir, 'versions', details.id, 'natives');
    fs.mkdirSync(nativesDir, { recursive: true });

    const classpath = this.buildClasspath(details, gameDir, platform, arch);
    const cleanUuid = account.uuid.replace(/-/g, '');
    const assetsDir = path.join(gameDir, 'assets');
    const assetIndexId = details.assetIndex?.id || details.inheritsFrom || details.id;
    const token = account.accessToken || '0';

    const replacements: Record<string, string> = {
      '${auth_player_name}': account.username,
      '${version_name}': details.id,
      '${game_directory}': gameDir,
      '${assets_root}': assetsDir,
      '${game_assets}': assetsDir,
      '${assets_index_name}': assetIndexId,
      '${auth_uuid}': cleanUuid,
      '${auth_access_token}': token,
      '${auth_session}': token,
      '${user_type}': account.type === 'microsoft' ? 'msa' : 'mojang',
      '${user_properties}': '{}',
      '${version_type}': details.type || 'release',
      '${natives_directory}': nativesDir,
      '${launcher_name}': 'MCLegacy',
      '${launcher_version}': '1.6.89',
      '${classpath_separator}': sep,
      '${library_directory}': path.join(gameDir, 'libraries'),
      '${classpath}': classpath,
    };

    const substitute = (str: string): string => {
      let out = str;
      for (const [k, v] of Object.entries(replacements)) {
        out = out.split(k).join(v);
      }
      return out;
    };

    // 1. Metadata JVM arguments
    if (details.arguments?.jvm) {
      for (const item of details.arguments.jvm) {
        for (const resolved of resolveArgumentItem(item, mojangOS, mojangArch)) {
          const sub = substitute(resolved);
          if (!args.includes(sub)) {
            args.push(sub);
          }
        }
      }
    }

    // Platform-specific essential JVM flags
    if (mojangOS === 'osx') {
      // Do NOT force -XstartOnFirstThread on LWJGL 2 (pre-1.13); only use it when metadata specifies it
      if (!args.includes('-Xdock:name=Minecraft')) {
        args.push('-Xdock:name=Minecraft');
      }
    } else if (mojangOS === 'windows') {
      const heapFlag =
        '-XX:HeapDumpPath=MojangTricksIntelDriversForPerformance_javaw.exe_minecraft.exe.heapdump';
      if (!args.includes(heapFlag)) {
        args.push(heapFlag);
      }
    }

    if (!args.includes('-Djava.net.preferIPv4Stack=true')) {
      args.push('-Djava.net.preferIPv4Stack=true');
    }

    if (!args.some((a) => a.startsWith('-Djava.library.path='))) {
      args.push(`-Djava.library.path=${nativesDir}`);
    }
    if (!args.some((a) => a.startsWith('-Dorg.lwjgl.librarypath='))) {
      args.push(`-Dorg.lwjgl.librarypath=${nativesDir}`);
    }

    if (!args.includes('-cp')) {
      args.push('-cp', classpath);
    }

    // Main Class
    args.push(details.mainClass || 'net.minecraft.client.main.Main');

    // 2. Game Arguments
    if (details.arguments?.game) {
      for (const item of details.arguments.game) {
        for (const resolved of resolveArgumentItem(item, mojangOS, mojangArch)) {
          args.push(substitute(resolved));
        }
      }
    } else if (details.minecraftArguments) {
      for (const token of details.minecraftArguments.trim().split(/\s+/)) {
        args.push(substitute(token));
      }
    }

    // 3. Resolution arguments
    if (installation.fullScreen) {
      args.push('--fullscreen');
    } else {
      args.push(
        '--width',
        String(installation.resolutionWidth || 854),
        '--height',
        String(installation.resolutionHeight || 480)
      );
    }

    return args;
  }

  public async launch(
    installation: Installation,
    windowCallbacks?: {
      onGameStart?: (visibility: Installation['launcherVisibility'], enabled: boolean) => void;
      onGameExit?: (visibility: Installation['launcherVisibility'], enabled: boolean) => void;
    }
  ): Promise<void> {
    if (this.state.status === 'running') {
      LauncherLogger.shared.log('Launch rejected: Minecraft is already running.', 'WARN');
      return;
    }

    const account = StorageService.shared.getActiveAccount();
    const gameDir =
      installation.gameDirectory && installation.gameDirectory.trim().length > 0
        ? installation.gameDirectory.trim()
        : StorageService.shared.defaultGameDir;

    fs.mkdirSync(gameDir, { recursive: true });

    try {
      this.setState({
        status: 'resolvingMetadata',
        message: `Resolving Minecraft ${installation.versionId}...`,
      });
      LauncherLogger.shared.log(
        `Initiating launch for profile '${installation.name}' (${installation.versionId}) as '${account.username}' on ${process.platform}...`,
        'INFO'
      );

      const details = await ManifestService.shared.fetchVersionDetails(installation.versionId);

      // Verify / Download Java Runtime
      this.setState({
        status: 'checkingJava',
        message: 'Verifying Java runtime...',
      });

      let javaExecutable = '';
      if (installation.javaPath && installation.javaPath.trim().length > 0 && fs.existsSync(installation.javaPath.trim())) {
        javaExecutable = installation.javaPath.trim();
        LauncherLogger.shared.log(`Using custom Java executable: ${javaExecutable}`, 'INFO');
      } else {
        const reqMajor =
          details.javaVersion?.majorVersion ||
          requiredJavaMajorForVersion(details.inheritsFrom || details.id);
        const managed = JavaManager.shared.findManagedJavaExecutable(reqMajor);
        if (managed) {
          javaExecutable = managed;
          LauncherLogger.shared.log(
            `Using managed Java ${reqMajor} runtime at ${managed}`,
            'INFO'
          );
        } else {
          const sysRuntimes = JavaManager.shared.scanSystemRuntimes();
          const sysMatch = sysRuntimes.find((r) => r.majorVersion === reqMajor);
          if (sysMatch) {
            javaExecutable = sysMatch.path;
            LauncherLogger.shared.log(
              `Using system Java ${sysMatch.majorVersion} at ${sysMatch.path}`,
              'INFO'
            );
          } else {
            this.setState({
              status: 'checkingJava',
              message: `Downloading Java ${reqMajor} runtime...`,
            });
            javaExecutable = await JavaManager.shared.ensureRuntime(reqMajor, (_frac, msg) => {
              this.setState({ status: 'checkingJava', message: msg });
            });
          }
        }
      }

      // Download and unpack game files & natives
      this.setState({
        status: 'downloading',
        message: `Preparing files for ${details.id}...`,
      });

      await DownloadService.shared.prepareInstallationGameFiles(details, gameDir, (prog) => {
        this.emitProgress(prog);
        this.setState({
          status: 'downloading',
          message: `Downloading ${prog.currentItem} (${prog.completedItems}/${prog.totalItems})...`,
        });
      });
      this.emitProgress(null);

      // Construct launch arguments
      this.setState({
        status: 'launching',
        message: 'Starting Minecraft JVM...',
      });

      const launchArgs = this.buildLaunchArguments(installation, details, account, gameDir);
      LauncherLogger.shared.log(
        `Executing: ${javaExecutable} ${launchArgs.join(' ')}`,
        'DEBUG'
      );

      const child = spawn(javaExecutable, launchArgs, {
        cwd: gameDir,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      this.activeProcess = child;
      const pid = child.pid || 0;
      this.setState({ status: 'running', pid });
      LauncherLogger.shared.log(
        `Minecraft Java process started successfully (PID ${pid}).`,
        'INFO'
      );

      windowCallbacks?.onGameStart?.(
        installation.launcherVisibility,
        installation.enableLauncherVisibility
      );

      child.stdout?.on('data', (chunk: Buffer) => {
        const lines = chunk.toString('utf-8').split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const level = trimmed.includes('ERROR') || trimmed.includes('Exception')
            ? 'ERROR'
            : trimmed.includes('WARN')
            ? 'WARN'
            : 'INFO';
          LauncherLogger.shared.log(trimmed, level, 'Minecraft');
        }
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        const lines = chunk.toString('utf-8').split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          LauncherLogger.shared.log(trimmed, 'ERROR', 'Minecraft');
        }
      });

      child.on('exit', (code) => {
        this.activeProcess = null;
        LauncherLogger.shared.log(
          `Minecraft process exited with code ${code ?? 0}.`,
          code === 0 ? 'INFO' : 'WARN'
        );
        this.setState({ status: 'idle' });
        windowCallbacks?.onGameExit?.(
          installation.launcherVisibility,
          installation.enableLauncherVisibility
        );
      });
    } catch (err: any) {
      this.emitProgress(null);
      const msg = err?.message || 'Unknown launch error';
      LauncherLogger.shared.log(`Launch failed: ${msg}`, 'ERROR');
      this.setState({ status: 'error', message: msg });
    }
  }

  public terminateGame(): void {
    if (this.activeProcess) {
      LauncherLogger.shared.log(
        `Terminating Minecraft process (PID ${this.activeProcess.pid})...`,
        'WARN'
      );
      this.activeProcess.kill('SIGTERM');
      this.activeProcess = null;
    }
    this.setState({ status: 'idle' });
  }
}
