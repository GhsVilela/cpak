'use client';

import { useEffect, useRef, useState } from 'react';
import { InfoIcon } from './icons';

interface DesktopSettingsProps {
  onNotify?: (message: string, type: 'success' | 'error' | 'info') => void;
}

export default function DesktopSettings({ onNotify }: DesktopSettingsProps) {
  const [bridge] = useState(() => (
    typeof window !== 'undefined' ? window.cpakDesktop : undefined
  ));
  const [info, setInfo] = useState<DesktopInfo | null>(null);
  const [saving, setSaving] = useState<keyof DesktopPreferences | null>(null);
  const notifyRef = useRef(onNotify);

  useEffect(() => {
    notifyRef.current = onNotify;
  }, [onNotify]);

  useEffect(() => {
    if (!bridge) return;

    let cancelled = false;
    bridge.getInfo()
      .then((nextInfo) => {
        if (!cancelled) setInfo(nextInfo);
      })
      .catch((error) => {
        if (!cancelled) {
          notifyRef.current?.(
            error instanceof Error ? error.message : 'Failed to load desktop settings',
            'error',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [bridge]);

  if (!bridge || !info) return null;

  const showStartWithWindows = info.platform === 'win32';
  const canStartWithWindows = showStartWithWindows && info.isPackaged;

  const handleToggle = async (key: keyof DesktopPreferences) => {
    if (saving) return;
    const enabled = !info.preferences[key];

    setSaving(key);
    try {
      const preferences = await bridge.updatePreferences({ [key]: enabled });
      setInfo((current) => (current ? { ...current, preferences } : current));
      notifyRef.current?.(
        key === 'startWithWindows'
          ? enabled
            ? 'CPAK will start with Windows in the system tray.'
            : 'Start with Windows disabled.'
          : enabled
            ? 'Close to tray enabled. CPAK will keep running in the system tray.'
            : 'Close to tray disabled.',
        'success',
      );
    } catch (error) {
      notifyRef.current?.(
        error instanceof Error ? error.message : 'Failed to update desktop settings',
        'error',
      );
    } finally {
      setSaving(null);
    }
  };

  const toggleClassName = (enabled: boolean, disabled = false): string => (
    `relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
      enabled
        ? 'border-transparent bg-[var(--platform-accent)]'
        : 'border-white/10 bg-white/[0.08]'
    } ${disabled ? 'cursor-not-allowed opacity-45' : ''}`
  );

  return (
    <section className="panel p-5 sm:p-6" data-testid="desktop-settings">
      <div className="mb-5 border-b border-white/[0.06] pb-4">
        <h2 className="section-title text-lg">Desktop App</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
          Control how CPAK runs on this computer. Automatic sync only runs while CPAK is open.
        </p>
      </div>

      <div className="space-y-5">
        {showStartWithWindows && (
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.055] bg-white/[0.022] px-4 py-3.5">
            <div className="min-w-0">
              <label className="text-[13px] font-semibold text-ink">Start with Windows</label>
              <p className="mt-1 text-xs leading-relaxed text-ink-subtle">
                Launch CPAK hidden in the system tray when you sign in to Windows, so
                scheduled syncs can run in the background.
              </p>
              {!info.isPackaged && (
                <p className="mt-1 text-xs font-medium text-amber-300/85">
                  Available in the installed desktop app.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleToggle('startWithWindows')}
              disabled={!canStartWithWindows || saving !== null}
              className={toggleClassName(info.preferences.startWithWindows, !canStartWithWindows)}
              role="switch"
              aria-label="Start with Windows"
              aria-checked={info.preferences.startWithWindows}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                  info.preferences.startWithWindows ? 'translate-x-[22px]' : 'translate-x-[3px]'
                }`}
              />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.055] bg-white/[0.022] px-4 py-3.5">
          <div className="min-w-0">
            <label className="text-[13px] font-semibold text-ink">Close to tray</label>
            <p className="mt-1 text-xs leading-relaxed text-ink-subtle">
              Closing the window keeps CPAK and the scheduler running in the system tray.
              Use <strong className="font-semibold text-ink-muted">Quit</strong> from the tray menu to exit completely.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleToggle('closeToTray')}
            disabled={saving !== null}
            className={toggleClassName(info.preferences.closeToTray)}
            role="switch"
            aria-label="Close to tray"
            aria-checked={info.preferences.closeToTray}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                info.preferences.closeToTray ? 'translate-x-[22px]' : 'translate-x-[3px]'
              }`}
            />
          </button>
        </div>
      </div>

      <div className="notice mt-5">
        <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-page-accent" />
        <p className="text-xs leading-relaxed text-ink-muted">
          Start with Windows launches CPAK after you sign in to Windows. Keep Close to tray
          enabled if you want closing the window to leave CPAK running in the background.
        </p>
      </div>
    </section>
  );
}
