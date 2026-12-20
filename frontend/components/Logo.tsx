'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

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
    <Link
      href="/"
      className={`${groupClass} inline-flex flex-col rounded-xl outline-none`}
      aria-label="CPAK — Cross Platform Achievement Keeper home"
    >
      <span className="inline-flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className={`relative flex shrink-0 items-center justify-center ${
            compact ? 'h-11 w-11' : 'h-14 w-14'
          }`}
        >
          <img
            src={`${basePath}/favicon.svg`}
            alt=""
            draggable={false}
            className="h-full w-full object-contain"
          />
        </span>
        <span className={`${compact ? 'text-[1.2rem]' : 'text-[1.35rem]'} font-[750] leading-none tracking-[0.02em] text-[#e0e8f5]`}>
          CPAK
        </span>
      </span>
      {!compact && (
        <span className="mt-1.5 whitespace-nowrap text-[8px] font-semibold uppercase leading-none tracking-[0.12em] text-ink-subtle">
          Cross Platform Achievement Keeper
        </span>
      )}
    </Link>
  );
}
