import { Menu, nativeImage, Tray } from 'electron';

export interface TrayOptions {
  iconPath: string;
  onOpen: () => void;
  onOpenDataDir: () => void;
  onOpenLogs: () => void;
  onQuit: () => void;
}

export function createTray(options: TrayOptions): Tray {
  const image = nativeImage.createFromPath(options.iconPath);
  const tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image);

  tray.setToolTip('CPAK');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open CPAK', click: options.onOpen },
      { type: 'separator' },
      { label: 'Open data folder', click: options.onOpenDataDir },
      { label: 'Open logs', click: options.onOpenLogs },
      { type: 'separator' },
      { label: 'Quit', click: options.onQuit },
    ]),
  );

  tray.on('double-click', options.onOpen);
  return tray;
}
