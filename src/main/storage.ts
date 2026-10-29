import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { AuthAccount, Installation, SavedLocalSkin } from '../shared/types';
import { getDefaultMinecraftDirectory, getLauncherDataDirectory } from './platform';

export class StorageService {
  private static instance: StorageService;
  public readonly launcherDataDir: string;
  public readonly defaultGameDir: string;

  private installationsPath: string;
  private accountsPath: string;
  private statePath: string;
  private skinsPath: string;

  private installations: Installation[] = [];
  private selectedInstallationId: string = '';
  private accounts: AuthAccount[] = [];
  private activeAccountId: string = '';
  private savedSkins: SavedLocalSkin[] = [];

  public constructor(customDataDir?: string) {
    this.launcherDataDir = customDataDir || getLauncherDataDirectory();
    this.defaultGameDir = getDefaultMinecraftDirectory();

    fs.mkdirSync(this.launcherDataDir, { recursive: true });

    this.installationsPath = path.join(this.launcherDataDir, 'installations.json');
    this.accountsPath = path.join(this.launcherDataDir, 'accounts.json');
    this.statePath = path.join(this.launcherDataDir, 'launcher_state.json');
    this.skinsPath = path.join(this.launcherDataDir, 'saved_skins.json');

    this.loadAll();
  }

  public static get shared(): StorageService {
    if (!StorageService.instance) {
      StorageService.instance = new StorageService();
    }
    return StorageService.instance;
  }

  private loadAll(): void {
    // Load state
    let savedState: { selectedInstallationId?: string; activeAccountId?: string } = {};
    if (fs.existsSync(this.statePath)) {
      try {
        savedState = JSON.parse(fs.readFileSync(this.statePath, 'utf-8'));
      } catch {
        savedState = {};
      }
    }

    // Load installations
    if (fs.existsSync(this.installationsPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.installationsPath, 'utf-8'));
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.installations = parsed;
        }
      } catch {
        this.installations = [];
      }
    }

    if (this.installations.length === 0) {
      this.installations = this.createDefaultInstallations();
      this.saveInstallations();
    }

    this.selectedInstallationId =
      savedState.selectedInstallationId &&
      this.installations.some((i) => i.id === savedState.selectedInstallationId)
        ? savedState.selectedInstallationId
        : this.installations[0].id;

    // Load accounts
    if (fs.existsSync(this.accountsPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.accountsPath, 'utf-8'));
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.accounts = parsed;
        }
      } catch {
        this.accounts = [];
      }
    }

    if (this.accounts.length === 0) {
      this.accounts = [this.createDefaultOfflineAccount('Steve')];
      this.saveAccounts();
    }

    this.activeAccountId =
      savedState.activeAccountId &&
      this.accounts.some((a) => a.id === savedState.activeAccountId)
        ? savedState.activeAccountId
        : this.accounts[0].id;

    // Load saved skins
    if (fs.existsSync(this.skinsPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.skinsPath, 'utf-8'));
        if (Array.isArray(parsed)) {
          this.savedSkins = parsed;
        }
      } catch {
        this.savedSkins = [];
      }
    }
  }

  private createDefaultInstallations(): Installation[] {
    const now = new Date().toISOString();
    return [
      {
        id: 'default-latest',
        name: 'Latest Release',
        versionId: 'latest-release',
        minMemoryMB: 1024,
        maxMemoryMB: 4096,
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
        jvmArguments: '-Xmx4G -XX:+UnlockExperimentalVMOptions -XX:+UseG1GC',
        createdDate: now,
        lastUsedDate: now,
      },
      {
        id: 'default-1-20-4',
        name: 'Minecraft 1.20.4',
        versionId: '1.20.4',
        minMemoryMB: 1024,
        maxMemoryMB: 4096,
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
        jvmArguments: '-Xmx4G -XX:+UnlockExperimentalVMOptions -XX:+UseG1GC',
        createdDate: now,
        lastUsedDate: now,
      },
      {
        id: 'default-1-8-9',
        name: 'Minecraft 1.8.9 (Classic)',
        versionId: '1.8.9',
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
        jvmArguments: '-Xmx2G',
        createdDate: now,
        lastUsedDate: now,
      },
    ];
  }

  public createDefaultOfflineAccount(username: string): AuthAccount {
    const hash = crypto.createHash('md5').update(`OfflinePlayer:${username}`).digest('hex');
    const uuid = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
    return {
      id: `offline-${username.toLowerCase()}`,
      username,
      uuid,
      type: 'offline',
      accessToken: '0',
    };
  }

  public getInstallations(): Installation[] {
    return [...this.installations];
  }

  public getSelectedInstallationId(): string {
    return this.selectedInstallationId;
  }

  public getSelectedInstallation(): Installation {
    return (
      this.installations.find((i) => i.id === this.selectedInstallationId) ||
      this.installations[0]
    );
  }

  public selectInstallation(id: string): void {
    if (this.installations.some((i) => i.id === id)) {
      this.selectedInstallationId = id;
      this.saveState();
    }
  }

  public saveInstallation(installation: Installation): Installation[] {
    const idx = this.installations.findIndex((i) => i.id === installation.id);
    if (idx >= 0) {
      this.installations[idx] = installation;
    } else {
      this.installations.push(installation);
    }
    this.selectedInstallationId = installation.id;
    this.saveInstallations();
    this.saveState();
    return this.getInstallations();
  }

  public deleteInstallation(id: string): Installation[] {
    if (this.installations.length <= 1) {
      return this.getInstallations();
    }
    this.installations = this.installations.filter((i) => i.id !== id);
    if (this.selectedInstallationId === id) {
      this.selectedInstallationId = this.installations[0].id;
    }
    this.saveInstallations();
    this.saveState();
    return this.getInstallations();
  }

  public getAccounts(): AuthAccount[] {
    return [...this.accounts];
  }

  public getActiveAccountId(): string {
    return this.activeAccountId;
  }

  public getActiveAccount(): AuthAccount {
    return (
      this.accounts.find((a) => a.id === this.activeAccountId) || this.accounts[0]
    );
  }

  public selectAccount(id: string): void {
    if (this.accounts.some((a) => a.id === id)) {
      this.activeAccountId = id;
      this.saveState();
    }
  }

  public addOrUpdateAccount(account: AuthAccount): AuthAccount[] {
    const idx = this.accounts.findIndex(
      (a) => a.id === account.id || a.username.toLowerCase() === account.username.toLowerCase()
    );
    if (idx >= 0) {
      this.accounts[idx] = account;
    } else {
      this.accounts.push(account);
    }
    this.activeAccountId = account.id;
    this.saveAccounts();
    this.saveState();
    return this.getAccounts();
  }

  public removeAccount(id: string): AuthAccount[] {
    if (this.accounts.length <= 1) return this.getAccounts();
    this.accounts = this.accounts.filter((a) => a.id !== id);
    if (this.activeAccountId === id) {
      this.activeAccountId = this.accounts[0].id;
    }
    this.saveAccounts();
    this.saveState();
    return this.getAccounts();
  }

  private saveInstallations(): void {
    fs.writeFileSync(this.installationsPath, JSON.stringify(this.installations, null, 2), 'utf-8');
  }

  private saveAccounts(): void {
    fs.writeFileSync(this.accountsPath, JSON.stringify(this.accounts, null, 2), 'utf-8');
  }

  public getSavedSkins(): SavedLocalSkin[] {
    return [...this.savedSkins];
  }

  public addSavedSkin(skin: SavedLocalSkin): SavedLocalSkin[] {
    const idx = this.savedSkins.findIndex((s) => s.id === skin.id);
    if (idx >= 0) {
      this.savedSkins[idx] = skin;
    } else {
      this.savedSkins.unshift(skin);
    }
    this.saveSkins();
    return this.getSavedSkins();
  }

  public removeSavedSkin(id: string): SavedLocalSkin[] {
    this.savedSkins = this.savedSkins.filter((s) => s.id !== id);
    this.saveSkins();
    return this.getSavedSkins();
  }

  private saveSkins(): void {
    fs.writeFileSync(this.skinsPath, JSON.stringify(this.savedSkins, null, 2), 'utf-8');
  }

  private saveState(): void {
    fs.writeFileSync(
      this.statePath,
      JSON.stringify(
        {
          selectedInstallationId: this.selectedInstallationId,
          activeAccountId: this.activeAccountId,
        },
        null,
        2
      ),
      'utf-8'
    );
  }
}
