'use client';

import type { ReactNode } from 'react';

interface StatTileProps {
  label: string;
  value?: ReactNode;
  dotColor?: string;
  icon?: ReactNode;
  title?: string;
  spanFull?: boolean;
  valueClassName?: string;
  bold?: boolean;
}

export function StatTile({
  label,
  value,
  dotColor,
  icon,
  title,
  spanFull = false,
  valueClassName = '',
  bold = true,
}: StatTileProps) {
  return (
    <div
      title={title}
      className={`flex min-w-[142px] shrink-0 flex-col justify-between gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.03] px-3.5 py-3 md:min-w-0 md:flex-1 ${
        spanFull ? 'col-span-2' : ''
      }`}
    >
      <span className="inline-flex min-w-0 items-center gap-1.5 text-[10px] font-semibold uppercase leading-tight tracking-[0.07em] text-ink-subtle">
        {icon ? (
          <span className="inline-flex shrink-0 items-center justify-center">{icon}</span>
        ) : dotColor ? (
          <span className="shrink-0 leading-none" style={{ color: dotColor }}>
            ●
          </span>
        ) : null}
        <span className="leading-tight">{label}</span>
      </span>
      {value !== undefined && (
        <span
          className={`tabular tracking-[-0.02em] ${bold ? 'text-[1.35rem] font-[680] leading-none' : 'text-sm font-medium leading-tight text-ink-muted'} ${valueClassName}`}
        >
          {value}
        </span>
      )}
    </div>
  );
}

export function StatsStrip({
  children,
  className = '',
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 md:mx-0 md:grid md:grid-cols-[repeat(auto-fit,minmax(140px,1fr))] md:gap-2.5 md:overflow-visible md:px-0 md:pb-0 ${className}`}
    >
      {children}
    </div>
  );
}
