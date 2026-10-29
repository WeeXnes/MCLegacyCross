import { app, BrowserWindow, clipboard, ipcMain, Menu, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import { StorageService } from './storage';
import { ManifestService } from './manifestService';
import { JavaManager } from './javaManager';
import { LauncherLogger } from './logger';
import { LaunchService } from './launchService';
import { AuthService } from './authService';
import { InitialLauncherData, Installation } from '../shared/types';

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 860,
    height: 540,
    minWidth: 760,
    minHeight: 500,
    title: 'Minecraft Launcher 1.6.89',
    backgroundColor: '#E6E6E6',
    autoHideMenuBar: process.platform !== 'darwin',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
  }

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  if (process.env.MCLEGACY_SCREENSHOT_PATH) {
    const outPath = process.env.MCLEGACY_SCREENSHOT_PATH;
    mainWindow.webContents.on('did-finish-load', () => {
      setTimeout(async () => {
        if (mainWindow) {
          const img = await mainWindow.webContents.capturePage();
          fs.mkdirSync(path.dirname(outPath), { recursive: true });
          fs.writeFileSync(outPath, img.toPNG());
          app.quit();
        }
      }, 1200);
    });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  // Forward live logs, launch states, and download progress to renderer
  LauncherLogger.shared.subscribe((entry) => {
    mainWindow?.webContents.send('mclegacy:log', entry);
  });

  LaunchService.shared.onStateChange((state) => {
    mainWindow?.webContents.send('mclegacy:launchState', state);
  });

  LaunchService.shared.onProgressChange((progress) => {
    mainWindow?.webContents.send('mclegacy:downloadProgress', progress);
  });

  ipcMain.handle('mclegacy:getInitialData', async (): Promise<InitialLauncherData> => {
    const storage = StorageService.shared;
    const manifestService = ManifestService.shared;
    const javaManager = JavaManager.shared;

    return {
      platform:
        process.platform === 'win32'
          ? 'win32'
          : process.platform === 'darwin'
          ? 'darwin'
          : 'linux',
      arch: process.arch,
      defaultGameDir: storage.defaultGameDir,
      defaultJavaPath: javaManager.getDefaultJavaExecutablePath(),
      installations: storage.getInstallations(),
      selectedInstallationId: storage.getSelectedInstallationId(),
      accounts: storage.getAccounts(),
      activeAccountId: storage.getActiveAccountId(),
      manifest: manifestService.getManifest(),
      modLoaderVersions: manifestService.getModLoaderVersions(),
      logs: LauncherLogger.shared.getLogs(),
      launchState: LaunchService.shared.getState(),
      managedRuntimes: javaManager.getManagedRuntimes(),
      systemRuntimes: javaManager.getSystemRuntimes(),
    };
  });

  ipcMain.handle('mclegacy:refreshManifests', async () => {
    return await ManifestService.shared.refreshAll();
  });

  ipcMain.handle('mclegacy:selectInstallation', (_e, id: string) => {
    StorageService.shared.selectInstallation(id);
    return StorageService.shared.getSelectedInstallationId();
  });

  ipcMain.handle('mclegacy:saveInstallation', (_e, inst: Installation) => {
    const list = StorageService.shared.saveInstallation(inst);
    return {
      installations: list,
      selectedInstallationId: StorageService.shared.getSelectedInstallationId(),
    };
  });

  ipcMain.handle('mclegacy:deleteInstallation', (_e, id: string) => {
    const list = StorageService.shared.deleteInstallation(id);
    return {
      installations: list,
      selectedInstallationId: StorageService.shared.getSelectedInstallationId(),
    };
  });

  ipcMain.handle('mclegacy:launchGame', async (_e, inst: Installation) => {
    await LaunchService.shared.launch(inst, {
      onGameStart: (visibility, enabled) => {
        if (!enabled || !mainWindow) return;
        if (visibility === 'Close launcher when game starts') {
          app.quit();
        } else if (visibility === 'Hide launcher and re-open when game closes') {
          mainWindow.hide();
        }
      },
      onGameExit: (visibility, enabled) => {
        if (!enabled || !mainWindow) return;
        if (visibility === 'Hide launcher and re-open when game closes') {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    });
  });

  ipcMain.handle('mclegacy:killGame', () => {
    LaunchService.shared.terminateGame();
  });

  ipcMain.handle('mclegacy:openFolder', (_e, dirPath?: string) => {
    const target =
      dirPath && dirPath.trim().length > 0
        ? dirPath.trim()
        : StorageService.shared.defaultGameDir;
    fs.mkdirSync(target, { recursive: true });
    shell.openPath(target);
  });

  ipcMain.handle('mclegacy:openExternal', (_e, url: string) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
  });

  ipcMain.handle('mclegacy:copyToClipboard', (_e, text: string) => {
    clipboard.writeText(text);
  });

  ipcMain.handle('mclegacy:clearLogs', () => {
    LauncherLogger.shared.clear();
  });

  // Accounts
  ipcMain.handle('mclegacy:addOfflineAccount', (_e, username: string) => {
    const accounts = AuthService.shared.addOfflineAccount(username);
    return {
      accounts,
      activeAccountId: StorageService.shared.getActiveAccountId(),
    };
  });

  ipcMain.handle('mclegacy:selectAccount', (_e, id: string) => {
    StorageService.shared.selectAccount(id);
    return StorageService.shared.getActiveAccountId();
  });

  ipcMain.handle('mclegacy:removeAccount', (_e, id: string) => {
    const accounts = StorageService.shared.removeAccount(id);
    return {
      accounts,
      activeAccountId: StorageService.shared.getActiveAccountId(),
    };
  });

  ipcMain.handle('mclegacy:requestMicrosoftDeviceCode', async () => {
    return await AuthService.shared.requestMicrosoftDeviceCode();
  });

  ipcMain.handle('mclegacy:pollMicrosoftLogin', async (_e, deviceCode) => {
    await AuthService.shared.pollForMicrosoftLogin(deviceCode);
    return {
      accounts: StorageService.shared.getAccounts(),
      activeAccountId: StorageService.shared.getActiveAccountId(),
    };
  });

  ipcMain.handle('mclegacy:cancelMicrosoftLogin', () => {
    AuthService.shared.cancelDeviceCodeFlow();
  });

  // Managed Java Runtimes
  ipcMain.handle('mclegacy:installJavaRuntime', async (_e, majorVersion: number) => {
    await JavaManager.shared.ensureRuntime(majorVersion);
    return {
      managedRuntimes: JavaManager.shared.getManagedRuntimes(),
      systemRuntimes: JavaManager.shared.scanSystemRuntimes(),
    };
  });

  ipcMain.handle('mclegacy:deleteJavaRuntime', (_e, majorVersion: number) => {
    JavaManager.shared.deleteRuntime(majorVersion);
    return {
      managedRuntimes: JavaManager.shared.getManagedRuntimes(),
      systemRuntimes: JavaManager.shared.scanSystemRuntimes(),
    };
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();

  // Trigger background manifest refresh on startup
  ManifestService.shared.refreshAll().catch(() => {});

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
