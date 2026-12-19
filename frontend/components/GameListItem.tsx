'use client';

import type { CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import TrophyCounts from './TrophyCounts';
import { getCurrentListReturnTo } from '../lib/navigation';
import { EllipsisIcon, EyeIcon, EyeOffIcon, PencilIcon } from './icons';

interface GameListItemProps {
  game: {
    _id: string;
    gameId: string;
    title: string;
    customTitle?: string;
    platform: 'steam' | 'xbox' | 'playstation';
    achievementsTotal: number;
    achievementsUnlocked: number;
    completionPercent: number;
    iconImagePath?: string;
    profileId: string;
    currentGamerscore?: number;
    maxGamerscore?: number;
    trophyBronze?: number;
    trophySilver?: number;
    trophyGold?: number;
    trophyPlatinum?: number;
    hasPlatinum?: boolean;
    isMythic?: boolean;
    hasAchievementGroups?: boolean;
    baseGameAchievementsTotal?: number;
    baseGameAchievementsUnlocked?: number;
    isHidden?: boolean;
  };
  onEdit?: () => void;
  onHide?: () => void;
  onActions?: () => void;
}

function platformAccent(platform: string) {
  if (platform === 'xbox') return 'var(--xbox-accent)';
  if (platform === 'playstation') return 'var(--playstation-accent)';
  return 'var(--steam-accent)';
}

export default function GameListItem({ game, onEdit, onHide, onActions }: GameListItemProps) {
  const router = useRouter();
  const displayTitle = game.customTitle || game.title;
  const accent = platformAccent(game.platform);
  const hasTrophyCounts =
    game.hasPlatinum === true ||
    game.trophyPlatinum != null ||
    game.trophyGold != null ||
    game.trophySilver != null ||
    game.trophyBronze != null;

  const handleClick = () => {
    const params = new URLSearchParams({ id: game.gameId, profileId: game.profileId });
    const returnTo = getCurrentListReturnTo(game.platform);
    if (returnTo) params.set('returnTo', returnTo);
    router.push(`/${game.platform}/game?${params.toString()}`);
  };

  const renderPlatformStats = () => {
    if (game.platform === 'xbox' && game.maxGamerscore !== undefined && game.maxGamerscore > 0) {
      return (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-subtle">
          <span className="tabular">{game.achievementsUnlocked} / {game.achievementsTotal}</span>
          <span className="text-white/20">•</span>
          <span className="tabular">
            {(game.currentGamerscore ?? 0).toLocaleString()}&thinsp;/&thinsp;{game.maxGamerscore.toLocaleString()} G
          </span>
        </span>
      );
    }
    if (game.platform === 'playstation' && hasTrophyCounts) {
      return (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-subtle">
          <span className="tabular">{game.achievementsUnlocked} / {game.achievementsTotal}</span>
          <span className="text-white/20">•</span>
          <TrophyCounts
            platinum={game.trophyPlatinum}
            gold={game.trophyGold}
            silver={game.trophySilver}
            bronze={game.trophyBronze}
            showPlatinum={game.hasPlatinum === true}
            className="text-xs text-ink-muted"
          />
        </span>
      );
    }
    return (
      <span className="tabular text-xs text-ink-subtle">
        {game.achievementsUnlocked} / {game.achievementsTotal}
      </span>
    );
  };

  return (
    <div
      onClick={handleClick}
      style={{ '--platform-accent': accent } as CSSProperties}
      className="group flex cursor-pointer items-center gap-3 rounded-2xl border border-white/[0.055] bg-white/[0.028] p-2.5 transition-colors hover:border-white/[0.11] hover:bg-white/[0.055] sm:gap-4 sm:p-3"
    >
      <div className="h-12 w-12 flex-shrink-0 overflow-hidden rounded-xl border border-white/[0.07] bg-[#0c0f16] sm:h-14 sm:w-14">
        {game.iconImagePath ? (
          <img
            src={`/api/icons/${game.iconImagePath}`}
            alt={displayTitle}
            className="h-full w-full object-cover"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center text-lg font-[700]"
            style={{ color: accent, backgroundColor: 'rgba(255,255,255,0.035)' }}
          >
            {displayTitle.charAt(0).toUpperCase()}
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <h3 className="truncate text-[13px] font-semibold tracking-[-0.01em] text-ink sm:text-sm">
          {displayTitle}
        </h3>
        <div className="mt-1 flex min-w-0 items-center gap-3">
          {renderPlatformStats()}
        </div>
      </div>

      <div className="flex flex-shrink-0 items-center justify-end gap-1.5 sm:gap-2.5">
        {onHide && (
          <button
            onClick={(e) => { e.stopPropagation(); onHide(); }}
            className="hidden h-8 w-8 items-center justify-center rounded-full text-ink-subtle opacity-0 transition hover:bg-white/[0.07] hover:text-ink group-hover:opacity-100 focus-visible:opacity-100 md:inline-flex"
            aria-label={game.isHidden ? 'Unhide game' : 'Hide game'}
            title={game.isHidden ? 'Unhide game' : 'Hide game'}
          >
            {game.isHidden ? <EyeIcon className="h-4 w-4" /> : <EyeOffIcon className="h-4 w-4" />}
          </button>
        )}
        {onEdit && (
          <button
            onClick={(e) => { e.stopPropagation(); onEdit(); }}
            className="hidden h-8 w-8 items-center justify-center rounded-full text-ink-subtle opacity-0 transition hover:bg-white/[0.07] hover:text-ink group-hover:opacity-100 focus-visible:opacity-100 md:inline-flex"
            aria-label="Edit game"
          >
            <PencilIcon className="h-4 w-4" />
          </button>
        )}

        <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-white/10 sm:block">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${game.completionPercent}%`,
              backgroundColor: game.completionPercent === 100 ? 'var(--success)' : accent,
            }}
          />
        </div>
        <span
          className={`tabular w-10 text-right text-sm font-semibold ${
            game.completionPercent === 100 ? 'text-emerald-300' : 'text-ink'
          }`}
        >
          {game.completionPercent}%
        </span>

        {onActions && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onActions(); }}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-subtle transition-colors hover:bg-white/[0.06] hover:text-ink focus-visible:outline-none md:hidden"
            aria-label={`Game options for ${displayTitle}`}
            aria-haspopup="dialog"
          >
            <EllipsisIcon className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
