import { Menu, nativeImage, Tray } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';

export interface TrayPreferences {
  startWithWindows: boolean;
  closeToTray: boolean;
}

export interface TrayOptions {
  iconPath: string;
  preferences: TrayPreferences;
  showStartWithWindows: boolean;
  startWithWindowsAvailable: boolean;
  onOpen: () => void;
  onOpenDataDir: () => void;
  onOpenLogs: () => void;
  onToggleStartWithWindows: (enabled: boolean) => void;
  onToggleCloseToTray: (enabled: boolean) => void;
  onQuit: () => void;
}

function buildContextMenu(options: TrayOptions): Menu {
  const template: MenuItemConstructorOptions[] = [
    { label: 'Open CPAK', click: options.onOpen },
    { type: 'separator' },
  ];

  if (options.showStartWithWindows) {
    template.push({
      label: 'Start with Windows',
      type: 'checkbox',
      checked: options.preferences.startWithWindows,
      enabled: options.startWithWindowsAvailable,
      click: (item) => options.onToggleStartWithWindows(item.checked),
    });
  }

  template.push(
    {
      label: 'Close to tray',
      type: 'checkbox',
      checked: options.preferences.closeToTray,
      click: (item) => options.onToggleCloseToTray(item.checked),
    },
    { type: 'separator' },
    { label: 'Open data folder', click: options.onOpenDataDir },
    { label: 'Open logs', click: options.onOpenLogs },
    { type: 'separator' },
    { label: 'Quit', click: options.onQuit },
  );

  return Menu.buildFromTemplate(template);
}

export function createTray(options: TrayOptions): Tray {
  const image = nativeImage.createFromPath(options.iconPath);
  const tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image);

  tray.setToolTip('CPAK');
  tray.setContextMenu(buildContextMenu(options));
  tray.on('double-click', options.onOpen);
  return tray;
}

export function updateTrayMenu(tray: Tray, options: TrayOptions): void {
  tray.setContextMenu(buildContextMenu(options));
}
