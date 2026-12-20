'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import GameSearchInput from './GameSearchInput';
import ViewModeSelector, { ViewMode } from './ViewModeSelector';
import { SlidersIcon, XIcon } from './icons';

interface GameToolbarProps {
  accent?: string;
  onSearch: (query: string) => void;
  searchPlaceholder?: string;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onlyCompleted: boolean;
  onOnlyCompletedChange: (value: boolean) => void;
  /** Optional second filter toggle shown next to "100% Only". */
  secondaryFilterLabel?: string;
  secondaryFilter?: boolean;
  onSecondaryFilterChange?: (value: boolean) => void;
  secondaryFilterTitle?: string;
  showHidden: boolean;
  onShowHiddenChange: (value: boolean) => void;
  showHiddenTitle?: string;
  generationOptions?: { value: string; label: string }[];
  generationFilter: string;
  onGenerationFilterChange: (value: string) => void;
  sortByOptions: { value: string; label: string }[];
  sortBy: string;
  onSortByChange: (value: string) => void;
  sortOrder: 'asc' | 'desc';
  onSortOrderChange: (value: 'asc' | 'desc') => void;
}

export default function GameToolbar({
  accent = 'var(--steam-accent)',
  onSearch,
  searchPlaceholder,
  viewMode,
  onViewModeChange,
  onlyCompleted,
  onOnlyCompletedChange,
  secondaryFilterLabel,
  secondaryFilter = false,
  onSecondaryFilterChange,
  secondaryFilterTitle,
  showHidden,
  onShowHiddenChange,
  showHiddenTitle = 'Show games you have manually hidden.',
  generationOptions,
  generationFilter,
  onGenerationFilterChange,
  sortByOptions,
  sortBy,
  onSortByChange,
  sortOrder,
  onSortOrderChange,
}: GameToolbarProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Prevent the library behind the mobile filter sheet from scrolling.
  useEffect(() => {
    if (!filtersOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [filtersOpen]);

  const activeFilterCount =
    (onlyCompleted ? 1 : 0) +
    (secondaryFilter ? 1 : 0) +
    (showHidden ? 1 : 0) +
    (generationFilter ? 1 : 0) +
    (sortBy !== 'completionPercent' ? 1 : 0) +
    (sortOrder !== 'desc' ? 1 : 0);

  const toggleClass = (on: boolean) =>
    `relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
      on ? 'border-transparent' : 'border-white/10 bg-white/[0.08]'
    }`;

  const toggleKnob = (on: boolean) =>
    `inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
      on ? 'translate-x-[22px]' : 'translate-x-[3px]'
    }`;

  const filterRowClass =
    'flex flex-row-reverse items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.028] px-3.5 py-3 md:flex-row md:justify-start md:rounded-none md:border-0 md:bg-transparent md:p-0';

  return (
    <div
      className={`sticky top-14 -mx-4 mb-4 border-b border-white/[0.055] bg-[#080a0f] px-4 py-2.5 sm:-mx-6 sm:px-6 md:static md:z-auto md:mx-0 md:mb-4 md:border-b-0 md:bg-transparent md:px-0 md:py-0 ${
        filtersOpen ? 'z-[70]' : 'z-30'
      }`}
      style={{ '--platform-accent': accent } as CSSProperties}
    >
      <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:gap-x-3 md:gap-y-2.5">
        <div className="flex items-center gap-2 md:w-72 md:flex-none">
          <div className="min-w-0 flex-1">
            <GameSearchInput onSearch={onSearch} placeholder={searchPlaceholder} />
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen((open) => !open)}
            aria-expanded={filtersOpen}
            aria-label="Toggle filters"
            title={filtersOpen ? 'Hide filters' : 'Show filters'}
            className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-ink-muted transition hover:bg-white/[0.075] hover:text-ink md:hidden"
          >
            <SlidersIcon className="h-[18px] w-[18px]" />
            {activeFilterCount > 0 && (
              <span
                className="absolute -right-1 -top-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-[#071018]"
                style={{ backgroundColor: accent }}
              >
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-2 md:contents">
          <ViewModeSelector viewMode={viewMode} onViewModeChange={onViewModeChange} />
        </div>

        {filtersOpen && (
          <button
            type="button"
            aria-label="Close filters"
            onClick={() => setFiltersOpen(false)}
            className="fixed inset-0 z-[55] bg-black/70 backdrop-blur-sm md:hidden"
          />
        )}

        <div
          className={`${
            filtersOpen ? 'flex' : 'hidden'
          } fixed inset-x-0 bottom-0 z-[60] max-h-[84dvh] flex-col overflow-hidden rounded-t-[24px] border-t border-white/[0.1] bg-[#11141c] shadow-2xl animate-sheet-up md:static md:z-auto md:flex md:max-h-none md:min-w-0 md:basis-full md:animate-none md:flex-row md:flex-wrap md:items-center md:gap-x-5 md:gap-y-2.5 md:overflow-visible md:rounded-none md:border-0 md:bg-transparent md:shadow-none`}
        >
          {/* Mobile sheet header */}
          <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3 md:hidden">
            <div>
              <p className="text-sm font-semibold text-ink">Filters & sorting</p>
              <p className="mt-0.5 text-[11px] text-ink-subtle">
                {activeFilterCount > 0 ? `${activeFilterCount} active` : 'Showing all games'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFiltersOpen(false)}
              aria-label="Done"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-ink-muted transition hover:text-ink"
            >
              <XIcon className="h-[18px] w-[18px]" />
            </button>
          </div>

          <div className="flex flex-col gap-2 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:flex-row md:flex-wrap md:items-center md:gap-x-4 md:gap-y-2.5 md:overflow-visible md:p-0">
            {/* 100% Only toggle */}
            <div className={filterRowClass}>
              <button
                role="switch"
                aria-label="100% Only"
                aria-checked={onlyCompleted}
                onClick={() => onOnlyCompletedChange(!onlyCompleted)}
                className={toggleClass(onlyCompleted)}
                style={onlyCompleted ? { backgroundColor: accent } : undefined}
              >
                <span className={toggleKnob(onlyCompleted)} />
              </button>
              <span className="whitespace-nowrap text-[13px] font-medium text-ink">100% Only</span>
            </div>

            {/* Optional platform-specific filter (Mythic / Platinum / Completed) */}
            {secondaryFilterLabel && onSecondaryFilterChange && (
              <div className={filterRowClass}>
                <button
                  role="switch"
                  aria-label={secondaryFilterLabel}
                  aria-checked={secondaryFilter}
                  onClick={() => onSecondaryFilterChange(!secondaryFilter)}
                  className={toggleClass(secondaryFilter)}
                  style={secondaryFilter ? { backgroundColor: accent } : undefined}
                >
                  <span className={toggleKnob(secondaryFilter)} />
                </button>
                <span
                  className="whitespace-nowrap text-[13px] font-medium text-ink"
                  title={secondaryFilterTitle}
                >
                  {secondaryFilterLabel}
                </span>
              </div>
            )}

            {/* Show Hidden toggle */}
            <div className={filterRowClass}>
              <button
                role="switch"
                aria-label="Show Hidden"
                aria-checked={showHidden}
                onClick={() => onShowHiddenChange(!showHidden)}
                className={toggleClass(showHidden)}
                style={showHidden ? { backgroundColor: accent } : undefined}
              >
                <span className={toggleKnob(showHidden)} />
              </button>
              <span
                className="whitespace-nowrap text-[13px] font-medium text-ink"
                title={showHiddenTitle}
              >
                Show Hidden
              </span>
            </div>

            {generationOptions && (
              <div className="flex flex-col gap-1.5 md:flex-row md:items-center md:gap-2">
                <label className="whitespace-nowrap text-xs font-medium text-ink-subtle">Platform:</label>
                <select
                  value={generationFilter}
                  onChange={(e) => onGenerationFilterChange(e.target.value)}
                  className="field !min-h-10 !w-full !rounded-xl !py-2 text-[13px] md:!w-auto"
                >
                  {generationOptions.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-col gap-1.5 md:flex-row md:items-center md:gap-2">
              <label className="whitespace-nowrap text-xs font-medium text-ink-subtle">Sort:</label>
              <div className="grid grid-cols-2 gap-2 md:flex md:items-center">
                <select
                  value={sortBy}
                  onChange={(e) => onSortByChange(e.target.value)}
                  className="field !min-h-10 !w-full !rounded-xl !py-2 text-[13px] md:!w-auto"
                >
                  {sortByOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                <select
                  value={sortOrder}
                  onChange={(e) => onSortOrderChange(e.target.value as 'asc' | 'desc')}
                  className="field !min-h-10 !w-full !rounded-xl !py-2 text-[13px] md:!w-auto"
                >
                  <option value="asc">Ascending</option>
                  <option value="desc">Descending</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
