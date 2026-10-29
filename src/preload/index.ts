import { contextBridge, ipcRenderer } from 'electron';
import {
  DeviceCodeResponse,
  DownloadProgress,
  InitialLauncherData,
  Installation,
  LaunchState,
  LogMessage,
} from '../shared/types';

export const mclegacyAPI = {
  getInitialData: (): Promise<InitialLauncherData> =>
    ipcRenderer.invoke('mclegacy:getInitialData'),
  refreshManifests: () => ipcRenderer.invoke('mclegacy:refreshManifests'),
  selectInstallation: (id: string): Promise<string> =>
    ipcRenderer.invoke('mclegacy:selectInstallation', id),
  saveInstallation: (inst: Installation) =>
    ipcRenderer.invoke('mclegacy:saveInstallation', inst),
  deleteInstallation: (id: string) =>
    ipcRenderer.invoke('mclegacy:deleteInstallation', id),
  launchGame: (inst: Installation): Promise<void> =>
    ipcRenderer.invoke('mclegacy:launchGame', inst),
  killGame: (): Promise<void> => ipcRenderer.invoke('mclegacy:killGame'),
  openFolder: (dirPath?: string): Promise<void> =>
    ipcRenderer.invoke('mclegacy:openFolder', dirPath),
  openExternal: (url: string): Promise<void> =>
    ipcRenderer.invoke('mclegacy:openExternal', url),
  copyToClipboard: (text: string): Promise<void> =>
    ipcRenderer.invoke('mclegacy:copyToClipboard', text),
  clearLogs: (): Promise<void> => ipcRenderer.invoke('mclegacy:clearLogs'),
  addOfflineAccount: (username: string) =>
    ipcRenderer.invoke('mclegacy:addOfflineAccount', username),
  selectAccount: (id: string): Promise<string> =>
    ipcRenderer.invoke('mclegacy:selectAccount', id),
  removeAccount: (id: string) => ipcRenderer.invoke('mclegacy:removeAccount', id),
  requestMicrosoftDeviceCode: (): Promise<DeviceCodeResponse> =>
    ipcRenderer.invoke('mclegacy:requestMicrosoftDeviceCode'),
  pollMicrosoftLogin: (deviceCode: DeviceCodeResponse) =>
    ipcRenderer.invoke('mclegacy:pollMicrosoftLogin', deviceCode),
  cancelMicrosoftLogin: (): Promise<void> =>
    ipcRenderer.invoke('mclegacy:cancelMicrosoftLogin'),
  installJavaRuntime: (majorVersion: number) =>
    ipcRenderer.invoke('mclegacy:installJavaRuntime', majorVersion),
  deleteJavaRuntime: (majorVersion: number) =>
    ipcRenderer.invoke('mclegacy:deleteJavaRuntime', majorVersion),
  onLog: (cb: (log: LogMessage) => void) => {
    const handler = (_e: any, log: LogMessage) => cb(log);
    ipcRenderer.on('mclegacy:log', handler);
    return () => ipcRenderer.removeListener('mclegacy:log', handler);
  },
  onLaunchState: (cb: (state: LaunchState) => void) => {
    const handler = (_e: any, state: LaunchState) => cb(state);
    ipcRenderer.on('mclegacy:launchState', handler);
    return () => ipcRenderer.removeListener('mclegacy:launchState', handler);
  },
  onDownloadProgress: (cb: (progress: DownloadProgress | null) => void) => {
    const handler = (_e: any, progress: DownloadProgress | null) => cb(progress);
    ipcRenderer.on('mclegacy:downloadProgress', handler);
    return () => ipcRenderer.removeListener('mclegacy:downloadProgress', handler);
  },
};

contextBridge.exposeInMainWorld('mclegacy', mclegacyAPI);
