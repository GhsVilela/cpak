import fs from 'fs';
import path from 'path';

export interface DesktopPreferences {
  startWithWindows: boolean;
  closeToTray: boolean;
}

export const DEFAULT_DESKTOP_PREFERENCES: DesktopPreferences = {
  startWithWindows: false,
  closeToTray: false,
};

export function getDesktopPreferencesPath(dataDir: string): string {
  return path.join(dataDir, 'desktop-settings.json');
}

export function normalizeDesktopPreferences(value: unknown): DesktopPreferences {
  const record = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  return {
    startWithWindows: record.startWithWindows === true,
    closeToTray: record.closeToTray === true,
  };
}

export function loadDesktopPreferences(dataDir: string): DesktopPreferences {
  try {
    const raw = fs.readFileSync(getDesktopPreferencesPath(dataDir), 'utf8');
    return normalizeDesktopPreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_DESKTOP_PREFERENCES };
  }
}

export function saveDesktopPreferences(
  dataDir: string,
  updates: Partial<DesktopPreferences>,
): DesktopPreferences {
  const current = loadDesktopPreferences(dataDir);
  const next = normalizeDesktopPreferences({ ...current, ...updates });
  const target = getDesktopPreferencesPath(dataDir);
  fs.mkdirSync(dataDir, { recursive: true });
  const tempPath = `${target}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  fs.renameSync(tempPath, target);
  return next;
}
