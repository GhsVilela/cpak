'use client';

import { useState } from 'react';
import { InfoIcon } from './icons';

export interface SchedulerSetting {
  scheduler_enabled?: string;
  scheduler_cron?: string;
}

interface SchedulerSettingsProps {
  values: SchedulerSetting;
  onChange: (key: keyof SchedulerSetting, value: string) => void;
  onSave: () => Promise<void>;
}

const COMMON_SCHEDULES = [
  { label: 'Daily at 3:00 AM', cron: '0 3 * * *' },
  { label: 'Daily at midnight', cron: '0 0 * * *' },
  { label: 'Every 6 hours', cron: '0 */6 * * *' },
  { label: 'Every 12 hours', cron: '0 */12 * * *' },
  { label: 'Weekly (Sunday at midnight)', cron: '0 0 * * 0' },
  { label: 'Monthly (1st at midnight)', cron: '0 0 1 * *' },
];

const getCronDescription = (cron: string): string => {
  if (!cron) return '';
  
  const found = COMMON_SCHEDULES.find(s => s.cron === cron);
  if (found) return found.label;
  
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return 'Invalid cron expression';
  
  const [minute, hour, dayOfMonth, month, dayOfWeek] = parts;
  
  let desc = 'Runs ';
  
  if (dayOfWeek !== '*') {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayNum = parseInt(dayOfWeek);
    if (!isNaN(dayNum) && dayNum >= 0 && dayNum <= 6) {
      desc += `every ${days[dayNum]} `;
    } else {
      desc += `on day of week ${dayOfWeek} `;
    }
  } else if (dayOfMonth !== '*') {
    desc += `on day ${dayOfMonth} of every month `;
  } else {
    desc += 'every day ';
  }
  
  if (hour !== '*' && minute !== '*') {
    const h = parseInt(hour);
    const m = parseInt(minute);
    if (!isNaN(h) && !isNaN(m)) {
      const period = h >= 12 ? 'PM' : 'AM';
      const displayHour = h > 12 ? h - 12 : h === 0 ? 12 : h;
      desc += `at ${displayHour}:${m.toString().padStart(2, '0')} ${period}`;
    } else {
      desc += `at hour ${hour}, minute ${minute}`;
    }
  } else if (hour === '*' && minute !== '*') {
    desc += `at minute ${minute} of every hour`;
  } else if (hour !== '*') {
    desc += `at hour ${hour}`;
  }
  
  return desc;
};

export default function SchedulerSettings({ values, onChange, onSave }: SchedulerSettingsProps) {
  const [saving, setSaving] = useState(false);
  const [customCron, setCustomCron] = useState(values.scheduler_cron || '0 3 * * *');
  const [isCustomMode, setIsCustomMode] = useState(() => {
    // Check if current cron value is one of the predefined schedules
    const currentCron = values.scheduler_cron || '0 3 * * *';
    return !COMMON_SCHEDULES.some(s => s.cron === currentCron);
  });

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave();
    } finally {
      setSaving(false);
    }
  };

  const handleCronChange = (cron: string) => {
    if (cron === 'custom') {
      // User selected "Custom..." from dropdown
      setIsCustomMode(true);
      // Don't update the actual cron value yet
    } else {
      // User selected a predefined schedule
      setIsCustomMode(false);
      setCustomCron(cron);
      onChange('scheduler_cron', cron);
    }
  };

  const handleCustomCronInput = (cron: string) => {
    setCustomCron(cron);
    onChange('scheduler_cron', cron);
  };

  const isEnabled = values.scheduler_enabled === 'true';
  const cronValue = values.scheduler_cron || '0 3 * * *';
  // For dropdown display: show 'custom' if in custom mode, otherwise show actual cron
  const dropdownValue = isCustomMode ? 'custom' : cronValue;

  return (
    <section className="panel p-5 sm:p-6">
      <div className="mb-5 border-b border-white/[0.06] pb-4">
        <h2 className="section-title text-lg">Automatic Sync Scheduler</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
          Configure automatic synchronization of all profiles on a schedule.
        </p>
      </div>

      <div className="space-y-5">
        {/* Enable/Disable Toggle */}
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.055] bg-white/[0.022] px-4 py-3.5">
          <div className="min-w-0">
            <label className="text-[13px] font-semibold text-ink">Enable Automatic Sync</label>
            <p className="mt-1 text-xs leading-relaxed text-ink-subtle">
              When enabled, all profiles will sync automatically according to the schedule below.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChange('scheduler_enabled', isEnabled ? 'false' : 'true')}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
              isEnabled
                ? 'border-transparent bg-[var(--platform-accent)]'
                : 'border-white/10 bg-white/[0.08]'
            }`}
            role="switch"
            aria-checked={isEnabled}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                isEnabled ? 'translate-x-[22px]' : 'translate-x-[3px]'
              }`}
            />
          </button>
        </div>

        {/* Schedule Selection */}
        <div className="space-y-4">
          <div>
            <label className="field-label">Sync Schedule</label>
            <select
              value={dropdownValue}
              onChange={(e) => handleCronChange(e.target.value)}
              disabled={!isEnabled}
              className="field"
            >
              {COMMON_SCHEDULES.map(({ label, cron }) => (
                <option key={cron} value={cron}>
                  {label}
                </option>
              ))}
              <option value="custom">Custom...</option>
            </select>
          </div>

          {isCustomMode && (
            <div>
              <label className="field-label">Custom Cron Expression</label>
              <input
                type="text"
                value={customCron}
                onChange={(e) => handleCustomCronInput(e.target.value)}
                disabled={!isEnabled}
                placeholder="0 3 * * *"
                className="field font-mono"
              />
              <p className="field-hint">
                Format: minute hour day month weekday (e.g., &quot;0 3 * * *&quot; = Daily at 3:00 AM)
              </p>
            </div>
          )}

          {isEnabled && cronValue && !isCustomMode && (
            <div className="notice">
              <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-page-accent" />
              <div>
                <p className="text-[13px] font-semibold text-ink">Schedule:</p>
                <p className="mt-0.5 text-[13px] text-ink-muted">{getCronDescription(cronValue)}</p>
                <p className="mt-1 font-mono text-[11px] text-ink-subtle">{cronValue}</p>
              </div>
            </div>
          )}

          {customCron && isCustomMode && (
            <div className="notice">
              <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-page-accent" />
              <div>
                <p className="text-[13px] font-semibold text-ink">Custom Schedule:</p>
                <p className="mt-0.5 text-[13px] text-ink-muted">{getCronDescription(customCron)}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 border-t border-white/[0.06] pt-5">
        <button onClick={handleSave} disabled={saving} className="btn btn-primary">
          {saving ? 'Saving...' : 'Save Scheduler Settings'}
        </button>
      </div>
    </section>
  );
}
