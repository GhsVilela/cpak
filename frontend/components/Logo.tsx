'use client';

import { usePathname } from 'next/navigation';

export default function Logo({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname();

  let groupClass = 'group';
  if (pathname?.startsWith('/steam')) {
    groupClass = 'group group-steam';
  } else if (pathname?.startsWith('/xbox') && !pathname.startsWith('/xbox-guide')) {
    groupClass = 'group group-xbox';
  } else if (pathname?.startsWith('/playstation')) {
    groupClass = 'group group-playstation';
  }

  return (
    <a
      href="/"
      className={`${groupClass} inline-flex items-center gap-2.5 rounded-xl outline-none`}
      aria-label="cpak home"
    >
      <span
        aria-hidden="true"
        className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-[11px] border border-white/10 bg-[#171c27] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors group-hover:border-white/20"
      >
        <span className="flex items-end gap-[3px]">
          <span className="h-2.5 w-[4px] rounded-full bg-[var(--steam-accent)]" />
          <span className="h-4 w-[4px] rounded-full bg-[var(--xbox-accent)]" />
          <span className="h-[18px] w-[4px] rounded-full bg-[var(--playstation-accent)]" />
        </span>
      </span>
      <span className="flex flex-col leading-none">
        <span className={`${compact ? 'text-[1.2rem]' : 'text-[1.35rem]'} font-[750] tracking-[-0.045em] text-white`}>
          cpak
        </span>
        {!compact && (
          <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.2em] text-ink-subtle">
            Achievement keeper
          </span>
        )}
      </span>
    </a>
  );
}
