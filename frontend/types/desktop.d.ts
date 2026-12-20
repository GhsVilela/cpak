interface DesktopPreferences {
  startWithWindows: boolean;
  closeToTray: boolean;
}

interface DesktopInfo {
  preferences: DesktopPreferences;
  platform: string;
  isPackaged: boolean;
}

interface CpakDesktopBridge {
  getInfo: () => Promise<DesktopInfo>;
  updatePreferences: (updates: Partial<DesktopPreferences>) => Promise<DesktopPreferences>;
}

interface Window {
  cpakDesktop?: CpakDesktopBridge;
}
