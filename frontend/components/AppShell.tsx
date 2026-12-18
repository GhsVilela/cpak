'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';
import Logo from './Logo';
import { PlayStationMark, SettingsIcon, SteamMark, XboxMark } from './icons';

type Platform = 'steam' | 'xbox' | 'playstation';

const navItems: { href: string; label: string; platform?: Platform; icon: 'steam' | 'xbox' | 'playstation' | 'settings' }[] = [
  { href: '/steam', label: 'Steam', platform: 'steam', icon: 'steam' },
  { href: '/xbox', label: 'Xbox', platform: 'xbox', icon: 'xbox' },
  { href: '/playstation', label: 'PlayStation', platform: 'playstation', icon: 'playstation' },
];

function NavIcon({
  icon,
  className,
  style,
}: {
  icon: 'steam' | 'xbox' | 'playstation' | 'settings';
  className?: string;
  style?: CSSProperties;
}) {
  if (icon === 'steam') return <SteamMark className={className} style={style} />;
  if (icon === 'xbox') return <XboxMark className={className} style={style} />;
  if (icon === 'playstation') return <PlayStationMark className={className} style={style} />;
  return <SettingsIcon className={className} style={style} />;
}

function getPlatform(pathname: string | null): Platform | null {
  if (!pathname) return null;
  if (pathname === '/steam' || pathname.startsWith('/steam/')) return 'steam';
  if ((pathname === '/xbox' || pathname.startsWith('/xbox/')) && !pathname.startsWith('/xbox-guide')) return 'xbox';
  if (pathname === '/playstation' || pathname.startsWith('/playstation/')) return 'playstation';
  return null;
}

function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isSettingsActive(pathname: string | null) {
  if (!pathname) return false;
  return (
    pathname.startsWith('/settings') ||
    pathname.startsWith('/setup') ||
    pathname.startsWith('/xbox-guide')
  );
}

function getMobileLabel(pathname: string | null) {
  if (!pathname) return 'cpak';
  const platform = getPlatform(pathname);
  if (platform) return `${platform} library`;
  if (pathname.startsWith('/settings/edit')) return 'Edit profile';
  if (pathname.startsWith('/settings')) return 'Settings';
  if (pathname.startsWith('/setup')) return 'Add account';
  if (pathname.startsWith('/xbox-guide')) return 'Xbox setup';
  return 'cpak';
}

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const platform = getPlatform(pathname);
  const accentStyle = platform
    ? undefined
    : ({ '--platform-accent': '#b7c4da', '--platform-accent-rgb': '183 196 218' } as CSSProperties);

  return (
    <div
      data-platform={platform ?? 'neutral'}
      style={accentStyle}
      className="min-h-dvh bg-canvas text-ink"
    >
      {/* Desktop navigation rail */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[244px] flex-col border-r border-white/[0.06] bg-[#0a0d13]/95 px-4 py-6 backdrop-blur-xl lg:flex">
        <div className="px-2">
          <Logo />
        </div>

        <nav aria-label="Primary" className="mt-10 flex flex-1 flex-col gap-1">
          <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-ink-subtle">
            Libraries
          </p>
          {navItems.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-white/[0.065] text-white'
                    : 'text-ink-muted hover:bg-white/[0.04] hover:text-white'
                }`}
                style={active && item.platform ? { color: `var(--${item.platform}-accent)` } : undefined}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full"
                    style={{ backgroundColor: item.platform ? `var(--${item.platform}-accent)` : 'var(--platform-accent)' }}
                  />
                )}
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                    active
                      ? 'border-white/10 bg-white/[0.06]'
                      : 'border-transparent bg-white/[0.025] group-hover:border-white/[0.07]'
                  }`}
                >
                  <NavIcon icon={item.icon} className="h-[17px] w-[17px]" />
                </span>
                {item.label}
              </Link>
            );
          })}

          <div className="my-4 h-px bg-white/[0.055]" />

          <Link
            href="/settings"
            aria-current={isSettingsActive(pathname) ? 'page' : undefined}
            className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
              isSettingsActive(pathname)
                ? 'bg-white/[0.065] text-white'
                : 'text-ink-muted hover:bg-white/[0.04] hover:text-white'
            }`}
          >
            {isSettingsActive(pathname) && (
              <span
                aria-hidden="true"
                className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-[#b7c4da]"
              />
            )}
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                isSettingsActive(pathname)
                  ? 'border-white/10 bg-white/[0.06]'
                  : 'border-transparent bg-white/[0.025] group-hover:border-white/[0.07]'
              }`}
            >
              <SettingsIcon className="h-[17px] w-[17px]" />
            </span>
            Settings
          </Link>
        </nav>

        <div className="mt-6 rounded-2xl border border-white/[0.055] bg-white/[0.025] px-4 py-3.5">
          <p className="text-xs font-semibold text-ink">Your library, kept local.</p>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-subtle">
            Steam, Xbox and PlayStation progress in one private place.
          </p>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-40 border-b border-white/[0.055] bg-[#080a0f]/95 pt-safe backdrop-blur-xl lg:hidden">
        <div className="flex h-[72px] items-center justify-between px-4 sm:px-6">
          <Logo compact />
          <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-ink-subtle">
            {getMobileLabel(pathname)}
          </span>
        </div>
      </header>

      <div className="lg:pl-[244px]">
        {/* Soft platform wash behind the page header, never a hard glow. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[360px] lg:left-[244px]"
          style={{
            background:
              'radial-gradient(760px 280px at 28% -60px, rgb(var(--platform-accent-rgb) / 0.085), transparent 72%)',
          }}
        />
        <main className="relative mx-auto min-h-[calc(100dvh-4.5rem)] w-full max-w-[1540px] px-4 pb-28 pt-5 sm:px-6 lg:min-h-dvh lg:px-8 lg:pb-12 lg:pt-8 xl:px-10">
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Primary mobile"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-white/[0.075] bg-[#0b0e14]/95 pb-safe backdrop-blur-xl lg:hidden"
      >
        <div className="mx-auto grid h-[58px] max-w-lg grid-cols-4">
          {[...navItems, { href: '/settings', label: 'Settings', icon: 'settings' as const }].map((item) => {
            const active =
              item.href === '/settings'
                ? isSettingsActive(pathname)
                : isActive(pathname, item.href);
            const accent = item.platform ? `var(--${item.platform}-accent)` : '#c8d3e6';
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
                  active ? 'text-white' : 'text-ink-subtle hover:text-ink-muted'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-[2px] w-6 rounded-b-full"
                    style={{ backgroundColor: accent }}
                  />
                )}
                <NavIcon
                  icon={item.icon}
                  className="h-[21px] w-[21px]"
                  style={active ? { color: accent } : undefined}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
