'use client';

import type { CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import TrophyCounts from './TrophyCounts';
import { getCurrentListReturnTo } from '../lib/navigation';
import { EllipsisIcon, EyeIcon, EyeOffIcon, PencilIcon } from './icons';

interface GameHeroCardProps {
  game: {
    _id: string;
    gameId: string;
    title: string;
    customTitle?: string;
    platform: 'steam' | 'xbox' | 'playstation';
    achievementsTotal: number;
    achievementsUnlocked: number;
    completionPercent: number;
    heroImagePath?: string;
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

function platformColors(platform: string) {
  switch (platform) {
    case 'xbox':
      return { accent: 'var(--xbox-accent)', rgb: '155 234 58' };
    case 'playstation':
      return { accent: 'var(--playstation-accent)', rgb: '91 155 255' };
    default:
      return { accent: 'var(--steam-accent)', rgb: '94 184 255' };
  }
}

export default function GameHeroCard({ game, onEdit, onHide, onActions }: GameHeroCardProps) {
  const router = useRouter();
  const displayTitle = game.customTitle || game.title;
  const colors = platformColors(game.platform);

  const handleClick = () => {
    const params = new URLSearchParams({ id: game.gameId, profileId: game.profileId });
    const returnTo = getCurrentListReturnTo(game.platform);
    if (returnTo) params.set('returnTo', returnTo);
    router.push(`/${game.platform}/game?${params.toString()}`);
  };

  const renderProgressLabel = () => {
    if (game.platform === 'xbox' && game.maxGamerscore !== undefined && game.maxGamerscore > 0) {
      return (
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="tabular">{game.achievementsUnlocked} / {game.achievementsTotal}</span>
          <span className="text-white/30">•</span>
          <span className="tabular">
            {(game.currentGamerscore ?? 0).toLocaleString()}&thinsp;/&thinsp;{game.maxGamerscore.toLocaleString()} G
          </span>
        </span>
      );
    }

    const hasTrophyCounts =
      game.hasPlatinum === true ||
      game.trophyPlatinum != null ||
      game.trophyGold != null ||
      game.trophySilver != null ||
      game.trophyBronze != null;

    if (game.platform === 'playstation' && hasTrophyCounts) {
      return (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span className="tabular">{game.achievementsUnlocked} / {game.achievementsTotal}</span>
          <span className="text-white/30">•</span>
          <TrophyCounts
            platinum={game.trophyPlatinum}
            gold={game.trophyGold}
            silver={game.trophySilver}
            bronze={game.trophyBronze}
            showPlatinum={game.hasPlatinum === true}
            size={14}
            className="text-xs font-semibold text-white/85 sm:text-sm"
          />
        </span>
      );
    }

    return <span className="tabular">{game.achievementsUnlocked} / {game.achievementsTotal}</span>;
  };

  return (
    <div
      onClick={handleClick}
      style={
        {
          '--platform-accent': colors.accent,
          '--platform-accent-rgb': colors.rgb,
        } as CSSProperties
      }
      className="group relative aspect-[16/9] cursor-pointer select-none overflow-hidden rounded-[20px] border border-white/[0.075] bg-[#0f131b] shadow-[0_16px_36px_-24px_rgba(0,0,0,0.9)] transition duration-300 hover:border-white/[0.16] sm:aspect-[16/7]"
    >
      {game.heroImagePath ? (
        <img
          src={`/api/icons/${game.heroImagePath}`}
          alt={displayTitle}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.035]"
          loading="lazy"
          decoding="async"
        />
      ) : (
        <div
          className="surface-grid absolute inset-0 flex items-center justify-center"
          style={{
            background: `linear-gradient(135deg, rgb(${colors.rgb} / 0.25), #10141d 62%)`,
          }}
        >
          <span className="text-5xl font-[750] tracking-tight text-white/15 sm:text-6xl">
            {displayTitle.charAt(0).toUpperCase()}
          </span>
        </div>
      )}

      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#05070b] via-[#05070b]/40 to-transparent"
      />

      {/* Top-left completion chip */}
      <span
        className={`absolute left-3 top-3 z-[4] inline-flex h-7 items-center rounded-full border border-white/10 bg-black/55 px-3 text-xs font-bold backdrop-blur-md sm:left-4 sm:top-4 ${
          game.completionPercent === 100 ? 'text-emerald-300' : 'text-white'
        }`}
      >
        {game.completionPercent}%
      </span>

      {onActions && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onActions(); }}
          className="absolute right-2 top-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full text-white focus-visible:outline-none md:hidden"
          aria-label={`Game options for ${displayTitle}`}
          aria-haspopup="dialog"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-black/45 text-white/80 backdrop-blur-md">
            <EllipsisIcon className="h-3.5 w-3.5" />
          </span>
        </button>
      )}

      {onEdit && (
        <button
          onClick={(e) => { e.stopPropagation(); onEdit(); }}
          className="absolute left-4 top-14 z-10 hidden h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-black/60 text-white/75 opacity-0 backdrop-blur-md transition hover:bg-black/85 hover:text-white group-hover:opacity-100 focus-visible:opacity-100 md:inline-flex"
          aria-label="Edit game"
        >
          <PencilIcon className="h-3.5 w-3.5" />
        </button>
      )}
      {onHide && (
        <button
          onClick={(e) => { e.stopPropagation(); onHide(); }}
          className="absolute left-14 top-14 z-10 hidden h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-black/60 text-white/75 opacity-0 backdrop-blur-md transition hover:bg-black/85 hover:text-white group-hover:opacity-100 focus-visible:opacity-100 md:inline-flex"
          aria-label={game.isHidden ? 'Unhide game' : 'Hide game'}
          title={game.isHidden ? 'Unhide game' : 'Hide game'}
        >
          {game.isHidden ? <EyeIcon className="h-4 w-4" /> : <EyeOffIcon className="h-4 w-4" />}
        </button>
      )}

      <div className="absolute inset-x-0 bottom-0 z-[2] flex flex-col gap-1.5 p-3.5 sm:gap-2 sm:p-5">
        <h3 className="line-clamp-2 text-lg font-extrabold leading-tight tracking-[-0.025em] text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] sm:text-2xl">
          {displayTitle}
        </h3>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-white/75 sm:text-sm">
          {renderProgressLabel()}
        </div>
        <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-white/15 sm:mt-1.5">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${game.completionPercent}%`,
              backgroundColor: game.completionPercent === 100 ? 'var(--success)' : colors.accent,
            }}
          />
        </div>
      </div>
    </div>
  );
}
