'use client';

import type { ReactElement } from 'react';
import { GridIcon, HeroIcon, ListIcon } from './icons';

export type ViewMode = 'capsule' | 'list' | 'hero';

interface ViewModeSelectorProps {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
}

export default function ViewModeSelector({ viewMode, onViewModeChange }: ViewModeSelectorProps) {
  const modes: { value: ViewMode; label: string; icon: ReactElement }[] = [
    { value: 'capsule', label: 'Grid', icon: <GridIcon className="h-[17px] w-[17px]" /> },
    { value: 'list', label: 'List', icon: <ListIcon className="h-[17px] w-[17px]" /> },
    { value: 'hero', label: 'Hero', icon: <HeroIcon className="h-[17px] w-[17px]" /> },
  ];

  return (
    <div className="flex w-full items-center gap-0.5 rounded-xl border border-white/[0.065] bg-white/[0.03] p-1 md:w-auto">
      {modes.map((mode) => (
        <button
          key={mode.value}
          type="button"
          onClick={() => onViewModeChange(mode.value)}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-[9px] px-3 py-2 text-xs font-semibold transition-colors md:flex-none md:py-1.5 ${
            viewMode === mode.value
              ? 'bg-white/[0.1] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
              : 'text-ink-subtle hover:bg-white/[0.04] hover:text-ink'
          }`}
          title={mode.label}
          aria-label={mode.label}
          aria-pressed={viewMode === mode.value}
        >
          {mode.icon}
          <span className="hidden sm:inline">{mode.label}</span>
        </button>
      ))}
    </div>
  );
}
