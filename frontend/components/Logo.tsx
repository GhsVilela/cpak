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
      className={`${groupClass} inline-flex flex-col rounded-xl outline-none`}
      aria-label="cpak — Cross Platform Achievement Keeper home"
    >
      <span className="inline-flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-[11px] border border-white/10 bg-[#171c27] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors group-hover:border-white/20"
        >
          <img
            src="/favicon.svg"
            alt=""
            draggable={false}
            className="h-full w-full object-cover"
          />
        </span>
        <span className={`${compact ? 'text-[1.2rem]' : 'text-[1.35rem]'} font-[750] leading-none tracking-[-0.045em] text-white`}>
          cpak
        </span>
      </span>
      {!compact && (
        <span className="mt-1.5 whitespace-nowrap pl-[46px] text-[7px] font-semibold uppercase leading-none tracking-[0.06em] text-ink-subtle">
          Cross Platform Achievement Keeper
        </span>
      )}
    </a>
  );
}
