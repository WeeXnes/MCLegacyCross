export type ModLoaderType = 'vanilla' | 'fabric' | 'forge' | 'neoforge' | 'quilt';

export type VersionType = 'release' | 'snapshot' | 'old_beta' | 'old_alpha' | 'custom';

export type LauncherVisibilityRule =
  | 'Close launcher when game starts'
  | 'Keep the launcher open'
  | 'Hide launcher and re-open when game closes';

export interface Installation {
  id: string;
  name: string;
  versionId: string;
  gameDirectory?: string;
  javaPath?: string;
  jvmArguments?: string;
  minMemoryMB: number;
  maxMemoryMB: number;
  resolutionWidth: number;
  resolutionHeight: number;
  customResolution: boolean;
  fullScreen: boolean;
  modLoader: ModLoaderType;
  modLoaderVersion?: string;
  enableSnapshots: boolean;
  enableBeta: boolean;
  enableAlpha: boolean;
  askCrashAssistance: boolean;
  enableLauncherVisibility: boolean;
  launcherVisibility: LauncherVisibilityRule;
  createdDate: string;
  lastUsedDate: string;
}

export interface MinecraftVersionSummary {
  id: string;
  type: VersionType;
  url?: string;
  time?: string;
  releaseTime: string;
  sha1?: string;
}

export interface VersionManifest {
  latest: {
    release: string;
    snapshot: string;
  };
  versions: MinecraftVersionSummary[];
}

export interface OSRule {
  name?: string;
  version?: string;
  arch?: string;
}

export interface Rule {
  action: 'allow' | 'disallow';
  os?: OSRule;
  features?: Record<string, boolean>;
}

export type ArgumentItem =
  | string
  | {
      rules?: Rule[];
      value: string | string[];
    };

export interface ArtifactDownload {
  path?: string;
  sha1?: string;
  size?: number;
  url?: string;
}

export interface LibraryInfo {
  name: string;
  url?: string;
  downloads?: {
    artifact?: ArtifactDownload;
    classifiers?: Record<string, ArtifactDownload>;
  };
  natives?: Record<string, string>;
  rules?: Rule[];
}

export interface AssetIndexInfo {
  id: string;
  sha1?: string;
  size?: number;
  totalSize?: number;
  url: string;
}

export interface VersionDownloadInfo {
  sha1?: string;
  size?: number;
  url: string;
}

export interface VersionDetails {
  id: string;
  type: string;
  mainClass: string;
  javaVersion?: {
    component?: string;
    majorVersion: number;
  };
  assetIndex?: AssetIndexInfo;
  downloads?: {
    client?: VersionDownloadInfo;
    server?: VersionDownloadInfo;
  };
  libraries: LibraryInfo[];
  arguments?: {
    game?: ArgumentItem[];
    jvm?: ArgumentItem[];
  };
  minecraftArguments?: string;
  releaseTime?: string;
  inheritsFrom?: string;
  /** Version whose client jar is used (Forge profiles reuse the vanilla jar, e.g. "1.8.9"). */
  jar?: string;
}

export interface MinecraftSkinInfo {
  id: string;
  state: 'ACTIVE' | 'INACTIVE';
  url: string;
  variant: 'CLASSIC' | 'SLIM';
}

export interface MinecraftCapeInfo {
  id: string;
  state: 'ACTIVE' | 'INACTIVE';
  url: string;
  alias: string;
}

export interface MinecraftProfileDetails {
  id: string;
  name: string;
  skins: MinecraftSkinInfo[];
  capes: MinecraftCapeInfo[];
}

export interface SavedLocalSkin {
  id: string;
  name: string;
  variant: 'CLASSIC' | 'SLIM';
  dataUrl: string;
  createdDate: string;
}

export interface AuthAccount {
  id: string;
  username: string;
  uuid: string;
  type: 'microsoft' | 'offline';
  accessToken?: string;
}

export interface DeviceCodeResponse {
  user_code: string;
  device_code: string;
  verification_uri: string;
  expires_in: number;
  interval: number;
  message?: string;
}

export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

export interface LogMessage {
  id: string;
  timestamp: string;
  formattedTimestamp: string;
  source: string;
  level: LogLevel;
  message: string;
}

export interface DownloadProgress {
  currentItem: string;
  completedItems: number;
  totalItems: number;
  bytesDownloaded: number;
  totalBytes: number;
  fraction: number;
}

export interface JavaRuntimeInfo {
  path: string;
  versionString: string;
  majorVersion: number;
  vendor: string;
  isManaged: boolean;
}

export type LaunchState =
  | { status: 'idle' }
  | { status: 'resolvingMetadata'; message: string }
  | { status: 'checkingJava'; message: string }
  | { status: 'downloading'; message: string }
  | { status: 'launching'; message: string }
  | { status: 'running'; pid: number }
  | { status: 'error'; message: string };

export interface ModLoaderVersionsMap {
  fabric: string[];
  forge: string[];
  neoforge: string[];
  quilt: string[];
}

export interface InitialLauncherData {
  platform: 'win32' | 'linux' | 'darwin';
  arch: string;
  defaultGameDir: string;
  defaultJavaPath: string;
  installations: Installation[];
  selectedInstallationId: string;
  accounts: AuthAccount[];
  activeAccountId: string;
  manifest: VersionManifest;
  modLoaderVersions: ModLoaderVersionsMap;
  logs: LogMessage[];
  launchState: LaunchState;
  managedRuntimes: Record<number, string>;
  systemRuntimes: JavaRuntimeInfo[];
  savedSkins: SavedLocalSkin[];
}
