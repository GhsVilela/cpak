'use client';

import { useState, type ReactNode } from 'react';
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  PlatformMark,
} from './icons';

type Platform = 'steam' | 'xbox' | 'playstation';

const platformLabel: Record<Platform, string> = {
  steam: 'Steam',
  xbox: 'Xbox',
  playstation: 'PlayStation',
};

export function DetailBackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group mb-5 inline-flex items-center gap-1.5 rounded-lg py-1 text-[13px] font-semibold text-ink-muted transition hover:text-ink"
    >
      <ChevronLeftIcon className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
      Back to games
    </button>
  );
}

export function CompletionRing({ percent, size = 'md' }: { percent: number; size?: 'md' | 'lg' }) {
  const normalized = Math.min(100, Math.max(0, percent));
  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - normalized / 100);
  const dimensions = size === 'lg' ? 'h-16 w-16' : 'h-14 w-14';
  const complete = normalized >= 100;

  return (
    <div
      className={`relative flex ${dimensions} shrink-0 items-center justify-center rounded-full border border-white/[0.07] bg-black/25 backdrop-blur-md`}
      title={`${Math.round(percent)}% complete`}
    >
      <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 56 56" aria-hidden="true">
        <circle cx="28" cy="28" r={radius} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4" />
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke={complete ? 'var(--success)' : 'var(--platform-accent)'}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-700"
        />
      </svg>
      <span
        className={`tabular relative text-[11px] font-bold leading-none ${complete ? 'text-emerald-300' : 'text-ink'}`}
      >
        {Math.round(percent)}%
      </span>
    </div>
  );
}

export function GameDetailHero({
  platform,
  title,
  completionPercent,
  heroImagePath,
  capsuleImagePath,
  iconImagePath,
  stats,
}: {
  platform: Platform;
  title: string;
  completionPercent: number;
  heroImagePath?: string | null;
  capsuleImagePath?: string | null;
  iconImagePath?: string | null;
  stats: { label: string; value: ReactNode; warning?: boolean; title?: string }[];
}) {
  const coverImage = capsuleImagePath || iconImagePath;

  return (
    <section className="relative mb-6 overflow-hidden rounded-[22px] border border-white/[0.07] bg-panel shadow-panel">
      {/* Cinematic banner */}
      <div className="relative h-36 overflow-hidden sm:h-48">
        {heroImagePath ? (
          <img
            src={`/api/icons/${heroImagePath}`}
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="surface-grid h-full w-full"
            style={{
              background:
                'linear-gradient(120deg, rgb(var(--platform-accent-rgb) / 0.24), #11151e 58%, #0b0e14)',
            }}
          >
            <span className="absolute -right-2 top-1/2 -translate-y-1/2 text-[9rem] font-[750] leading-none tracking-tighter text-white/[0.045] sm:text-[12rem]">
              {title.charAt(0).toUpperCase()}
            </span>
          </div>
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-panel via-panel/25 to-transparent"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-panel/55 via-transparent to-transparent"
        />
      </div>

      <div className="relative px-4 pb-5 sm:px-6 sm:pb-6">
        <div className="-mt-10 flex items-end gap-3 sm:-mt-14 sm:gap-4">
          {/* Cover */}
          <div className="relative h-[104px] w-[76px] shrink-0 overflow-hidden rounded-[14px] border border-white/15 bg-[#11151e] shadow-lift sm:h-[132px] sm:w-[96px] sm:rounded-2xl">
            {coverImage ? (
              <img src={`/api/icons/${coverImage}`} alt={title} className="h-full w-full object-cover" />
            ) : (
              <div
                className="surface-grid flex h-full w-full items-center justify-center"
                style={{
                  background:
                    'linear-gradient(150deg, rgb(var(--platform-accent-rgb) / 0.28), #11151e 65%)',
                }}
              >
                <PlatformMark platform={platform} className="h-8 w-8 text-page-accent" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 pb-1">
            <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-page-accent">
              <PlatformMark platform={platform} className="h-3 w-3" />
              {platformLabel[platform]}
            </p>
            <h1 className="line-clamp-3 text-[22px] font-[720] leading-[1.06] tracking-[-0.03em] text-ink sm:text-[32px]">
              {title}
            </h1>
          </div>

          <div className="pb-1">
            <CompletionRing percent={completionPercent} size="lg" />
          </div>
        </div>

        {/* Progress line */}
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-subtle">
              Overall progress
            </span>
            <span className="tabular text-xs font-semibold text-page-accent">
              {Math.round(completionPercent)}% complete
            </span>
          </div>
          <div className="progress-track h-1.5">
            <div className="progress-fill" style={{ width: `${completionPercent}%` }} />
          </div>
        </div>

        {/* Stats */}
        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-white/[0.065] pt-4 sm:flex sm:flex-wrap sm:gap-0 sm:pt-4">
          {stats.map((stat) => (
            <div
              key={stat.label}
              title={stat.title}
              className="flex min-w-0 flex-col gap-1 sm:border-l sm:border-white/[0.07] sm:px-5 sm:first:border-l-0 sm:first:pl-0 sm:last:pr-0"
            >
              <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-subtle">
                {stat.label}
              </dt>
              <dd
                className={`tabular text-[13px] font-semibold leading-snug sm:text-sm ${
                  stat.warning ? 'text-amber-300' : 'text-ink'
                }`}
              >
                {stat.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export function DetailRow({
  icon,
  title,
  titleMeta,
  description,
  extra,
  rarity,
  unlockedAt,
  locked = false,
}: {
  icon: ReactNode;
  title: ReactNode;
  titleMeta?: ReactNode;
  description?: ReactNode;
  extra?: ReactNode;
  rarity?: ReactNode;
  unlockedAt?: string | null;
  locked?: boolean;
}) {
  return (
    <div
      className={`flex items-start gap-3 rounded-2xl border p-3 transition-colors sm:gap-4 sm:p-4 ${
        locked
          ? 'border-white/[0.045] bg-white/[0.018]'
          : 'border-white/[0.07] bg-white/[0.03] hover:border-white/[0.11] hover:bg-white/[0.045]'
      }`}
    >
      <div
        className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/[0.06] bg-[#0c1018] sm:h-14 sm:w-14 ${
          locked ? 'opacity-65 grayscale' : ''
        }`}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3
            className={`text-[14px] font-semibold leading-snug tracking-[-0.01em] sm:text-[15px] ${
              locked ? 'text-ink-muted' : 'text-ink'
            }`}
          >
            {title}
          </h3>
          {titleMeta}
        </div>
        {description && (
          <p className={`mt-1 text-xs leading-relaxed sm:text-[13px] ${locked ? 'text-ink-subtle' : 'text-ink-muted'}`}>
            {description}
          </p>
        )}
        {extra}
        {rarity}
        {unlockedAt && (
          <p className="mt-1.5 text-[11px] text-ink-subtle">
            Unlocked:{' '}
            {new Date(unlockedAt).toLocaleDateString('en-GB', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            })}
          </p>
        )}
      </div>
    </div>
  );
}

export function DetailSectionHeading({
  children,
  muted = false,
  className = '',
}: {
  children: ReactNode;
  muted?: boolean;
  className?: string;
}) {
  return (
    <h2
      className={`mb-3 flex items-center gap-2 text-base font-[650] tracking-[-0.015em] sm:text-lg ${
        muted ? 'text-ink-muted' : 'text-page-accent'
      } ${className}`}
    >
      {children}
    </h2>
  );
}

export function DetailGroupSection({
  title,
  percent,
  summary,
  defaultOpen = false,
  titleClassName = '',
  hideProgress = false,
  children,
}: {
  title: string;
  percent: number;
  summary?: ReactNode;
  defaultOpen?: boolean;
  titleClassName?: string;
  hideProgress?: boolean;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025] transition-colors">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 p-3.5 text-left transition-colors hover:bg-white/[0.03] sm:gap-4 sm:p-4"
      >
        <ChevronDownIcon
          className={`h-4 w-4 shrink-0 text-ink-subtle transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center justify-between gap-3">
            <span
              className={`min-w-0 truncate text-[15px] font-semibold tracking-[-0.01em] text-page-accent sm:text-base ${titleClassName}`}
              title={title}
            >
              {title}
            </span>
            {summary !== undefined && (
              <span className="tabular shrink-0 text-xs font-medium text-ink-subtle">{summary}</span>
            )}
          </span>
          {!hideProgress && (
            <span className="progress-track mt-2.5 block h-1.5">
              <span
                className="block h-full rounded-full transition-all duration-500"
                style={{ width: `${percent}%`, backgroundColor: 'var(--platform-accent)' }}
              />
            </span>
          )}
        </span>
      </button>

      {open && (
        <div className="border-t border-white/[0.06] px-3 py-3.5 sm:px-4 sm:py-4">
          {children}
        </div>
      )}
    </div>
  );
}

export function DetailLoading() {
  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-5 h-5 w-32 animate-pulse rounded-full bg-white/[0.05]" />
      <div className="panel mb-6 overflow-hidden">
        <div className="h-36 animate-pulse bg-white/[0.035] sm:h-48" />
        <div className="space-y-3 p-5">
          <div className="h-7 w-1/2 animate-pulse rounded-lg bg-white/[0.06]" />
          <div className="h-2 w-full animate-pulse rounded-full bg-white/[0.04]" />
          <div className="flex gap-6 pt-3">
            <div className="h-10 w-24 animate-pulse rounded-lg bg-white/[0.04]" />
            <div className="h-10 w-24 animate-pulse rounded-lg bg-white/[0.04]" />
          </div>
        </div>
      </div>
      <div className="space-y-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[76px] animate-pulse rounded-2xl bg-white/[0.025]" />
        ))}
      </div>
      <p className="sr-only">Loading game details...</p>
    </div>
  );
}

export function DetailErrorState({ message, onBack }: { message: string; onBack: () => void }) {
  return (
    <div className="mx-auto max-w-5xl">
      <div role="alert" className="notice notice-danger mb-4">
        {message}
      </div>
      <DetailBackButton onClick={onBack} />
    </div>
  );
}
