import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import { StorageService } from './storage';
import { ManifestService } from './manifestService';
import { JavaManager } from './javaManager';
import { LauncherLogger } from './logger';
import { LaunchService } from './launchService';
import { AuthService } from './authService';
import { SkinService } from './skinService';
import { InitialLauncherData, Installation, SavedLocalSkin } from '../shared/types';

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
    const initTab = process.env.MCLEGACY_SCREENSHOT_TAB;
    mainWindow.webContents.on('did-finish-load', () => {
      if (initTab && mainWindow) {
        mainWindow.webContents.executeJavaScript(`
          (function() {
            const buttons = Array.from(document.querySelectorAll('.mc-tab-btn'));
            const target = buttons.find(b => b.textContent && b.textContent.trim() === ${JSON.stringify(
              initTab
            )});
            if (target) target.click();
          })();
        `);
      }
      setTimeout(async () => {
        if (mainWindow) {
          const img = await mainWindow.webContents.capturePage();
          fs.mkdirSync(path.dirname(outPath), { recursive: true });
          fs.writeFileSync(outPath, img.toPNG());
          app.quit();
        }
      }, 1500);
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
      savedSkins: storage.getSavedSkins(),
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

  // Skin & Cape Editor IPC
  ipcMain.handle('mclegacy:fetchMinecraftProfile', async () => {
    return await SkinService.shared.fetchMinecraftProfile();
  });

  ipcMain.handle(
    'mclegacy:uploadSkinFromDataUrl',
    async (_e, dataUrl: string, variant: 'CLASSIC' | 'SLIM') => {
      return await SkinService.shared.uploadSkinFromDataUrl(dataUrl, variant);
    }
  );

  ipcMain.handle(
    'mclegacy:uploadSkinFromUrl',
    async (_e, skinUrl: string, variant: 'CLASSIC' | 'SLIM') => {
      return await SkinService.shared.uploadSkinFromUrl(skinUrl, variant);
    }
  );

  ipcMain.handle('mclegacy:resetSkin', async () => {
    return await SkinService.shared.resetSkin();
  });

  ipcMain.handle('mclegacy:setActiveCape', async (_e, capeId: string | null) => {
    return await SkinService.shared.setActiveCape(capeId);
  });

  ipcMain.handle('mclegacy:fetchRemoteImageAsDataUrl', async (_e, imageUrl: string) => {
    return await SkinService.shared.fetchRemoteImageAsDataUrl(imageUrl);
  });

  ipcMain.handle('mclegacy:fetchSkinByUsername', async (_e, username: string) => {
    return await SkinService.shared.fetchSkinByUsername(username);
  });

  ipcMain.handle('mclegacy:saveLocalSkin', (_e, skin: SavedLocalSkin) => {
    return SkinService.shared.saveLocalSkin(skin);
  });

  ipcMain.handle('mclegacy:deleteLocalSkin', (_e, id: string) => {
    return SkinService.shared.deleteLocalSkin(id);
  });

  ipcMain.handle('mclegacy:importSkinFileDialog', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Import Minecraft Skin (.png)',
      filters: [{ name: 'PNG Skin Image', extensions: ['png'] }],
      properties: ['openFile'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    const buf = fs.readFileSync(filePath);
    return {
      name: path.basename(filePath, '.png'),
      dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
    };
  });

  ipcMain.handle(
    'mclegacy:exportSkinFileDialog',
    async (_e, dataUrl: string, defaultName: string) => {
      if (!mainWindow) return false;
      const res = await dialog.showSaveDialog(mainWindow, {
        title: 'Export Minecraft Skin (.png)',
        defaultPath: `${defaultName || 'skin'}.png`,
        filters: [{ name: 'PNG Skin Image', extensions: ['png'] }],
      });
      if (res.canceled || !res.filePath) return false;
      const base64Match = dataUrl.match(/^data:image\/png;base64,(.+)$/);
      const rawBase64 = base64Match ? base64Match[1] : dataUrl;
      fs.writeFileSync(res.filePath, Buffer.from(rawBase64, 'base64'));
      return true;
    }
  );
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
