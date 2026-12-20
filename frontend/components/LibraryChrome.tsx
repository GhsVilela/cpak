'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronLeftIcon, ChevronRightIcon, PlatformMark, XIcon } from './icons';

type Platform = 'steam' | 'xbox' | 'playstation';

const platformMeta: Record<Platform, { eyebrow: string; addLabel: string }> = {
  steam: { eyebrow: 'Steam', addLabel: 'Add Steam Profile' },
  xbox: { eyebrow: 'Xbox', addLabel: 'Add Xbox Profile' },
  playstation: { eyebrow: 'PlayStation', addLabel: 'Add PlayStation Profile' },
};

export function LibraryHeader({
  platform,
  title,
  eyebrow,
  actions,
  children,
}: {
  platform: Platform;
  title: string;
  /** Platform profile ID for the selected account; falls back to the platform name. */
  eyebrow?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const profileEyebrow = eyebrow?.trim();
  const eyebrowText = profileEyebrow || platformMeta[platform].eyebrow;

  return (
    <header className="mb-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/[0.075] bg-page-accent text-page-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] sm:h-12 sm:w-12">
            <PlatformMark platform={platform} className="h-[22px] w-[22px] sm:h-6 sm:w-6" />
          </span>
          <div className="min-w-0">
            <p
              className={`eyebrow mb-1 truncate ${profileEyebrow ? 'normal-case tracking-[0.08em]' : ''}`}
              title={eyebrowText}
            >
              {eyebrowText}
            </p>
            <h1 className="page-title truncate">{title}</h1>
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="mt-4 flex flex-wrap items-center gap-2.5">{children}</div>}
    </header>
  );
}

export function SyncProgressBanner({
  message,
  progress,
  onCancel,
}: {
  message: string;
  progress: number;
  onCancel: () => void;
}) {
  return (
    <div className="notice notice-accent mb-4 flex-col gap-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-40" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
          </span>
          <p className="min-w-0 break-words text-[13px] font-semibold text-ink">{message}</p>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <div className="progress-track flex-1">
            <div className="progress-fill" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
          </div>
          <span className="tabular w-9 text-right text-xs font-semibold text-page-accent">{progress}%</span>
        </div>
        <p className="mt-2 text-[11px] text-ink-subtle">
          Sync in progress. This page updates automatically when it completes.
        </p>
      </div>
      <button type="button" onClick={onCancel} className="btn btn-secondary btn-sm shrink-0 self-start text-rose-300 sm:self-center">
        <XIcon className="h-3.5 w-3.5" />
        Cancel
      </button>
    </div>
  );
}

export function LibraryPagination({
  currentPage,
  itemsPerPage,
  totalCount,
  onPageChange,
  onItemsPerPageChange,
  countLabel,
}: {
  currentPage: number;
  itemsPerPage: number;
  totalCount: number;
  onPageChange: (page: number) => void;
  onItemsPerPageChange: (value: number) => void;
  countLabel?: string;
}) {
  if (totalCount <= 0) return null;
  const totalPages = Math.max(1, Math.ceil(totalCount / itemsPerPage));
  const from = (currentPage - 1) * itemsPerPage + 1;
  const to = Math.min(currentPage * itemsPerPage, totalCount);

  return (
    <div className="mt-5 flex flex-col gap-3 border-t border-white/[0.06] pt-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="tabular text-xs text-ink-subtle">
        Showing {from}–{to} of {totalCount} {countLabel || 'games'}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
        <label className="flex items-center gap-2 text-xs text-ink-subtle">
          Per page
          <select
            value={itemsPerPage}
            onChange={(e) => onItemsPerPageChange(Number(e.target.value))}
            aria-label="Items per page"
            className="field !min-h-8 !w-auto !rounded-lg !py-1 !pl-2.5 !pr-7 text-xs"
          >
            <option value="50">50</option>
            <option value="100">100</option>
            <option value="200">200</option>
            <option value="500">500</option>
          </select>
        </label>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
            disabled={currentPage === 1}
            aria-label="Previous page"
            className="btn btn-secondary btn-sm !px-2.5"
          >
            <ChevronLeftIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Previous</span>
          </button>
          <span className="tabular px-1.5 text-xs text-ink-muted">
            Page {currentPage} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage >= totalPages}
            aria-label="Next page"
            className="btn btn-secondary btn-sm !px-2.5"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRightIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function NoProfileEmpty({
  platform,
  description,
  href,
}: {
  platform: Platform;
  description: string;
  href: string;
}) {
  const meta = platformMeta[platform];
  const title = `No ${platform === 'playstation' ? 'PlayStation' : platform === 'steam' ? 'Steam' : 'Xbox'} profile yet`;
  return (
    <div className="panel flex flex-col items-center justify-center px-6 py-16 text-center sm:py-24">
      <span className="mb-5 flex h-16 w-16 items-center justify-center rounded-[22px] border border-white/[0.08] bg-page-accent text-page-accent">
        <PlatformMark platform={platform} className="h-8 w-8" />
      </span>
      <h2 className="text-xl font-[680] tracking-[-0.02em] text-ink">{title}</h2>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink-muted">{description}</p>
      <Link href={href} className="btn btn-primary btn-lg mt-6">
        {meta.addLabel}
      </Link>
    </div>
  );
}

export function InlineError({ message, className = '' }: { message: string; className?: string }) {
  return (
    <div role="alert" className={`notice notice-danger mb-4 ${className}`}>
      {message}
    </div>
  );
}
