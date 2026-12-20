import { contextBridge, ipcRenderer } from 'electron';

interface DesktopPreferences {
  startWithWindows: boolean;
  closeToTray: boolean;
}

interface DesktopInfo {
  preferences: DesktopPreferences;
  platform: string;
  isPackaged: boolean;
}

contextBridge.exposeInMainWorld('cpakDesktop', {
  getInfo: (): Promise<DesktopInfo> => ipcRenderer.invoke('desktop:get-info'),
  updatePreferences: (updates: Partial<DesktopPreferences>): Promise<DesktopPreferences> =>
    ipcRenderer.invoke('desktop:update-preferences', updates),
});
