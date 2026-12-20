'use client';

import type { CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import { getCurrentListReturnTo } from '../lib/navigation';
import { EllipsisIcon, EyeIcon, EyeOffIcon, PencilIcon } from './icons';
import { getImageUrl, handleImageError } from '../services/imageUrl';

interface GameTileProps {
  game: {
    _id: string;
    gameId: string;
    title: string;
    platform: 'steam' | 'xbox' | 'playstation';
    achievementsTotal: number;
    achievementsUnlocked: number;
    completionPercent: number;
    capsuleImagePath?: string;
    customTitle?: string;
    profileId: string;
    currentGamerscore?: number;
    maxGamerscore?: number;
    trophyPlatinum?: number;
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

function platformColors(platform: string): { accent: string; rgb: string } {
  switch (platform) {
    case 'steam':
      return { accent: 'var(--steam-accent)', rgb: '94 184 255' };
    case 'xbox':
      return { accent: 'var(--xbox-accent)', rgb: '155 234 58' };
    case 'playstation':
      return { accent: 'var(--playstation-accent)', rgb: '91 155 255' };
    default:
      return { accent: '#b7c4da', rgb: '183 196 218' };
  }
}

export default function GameTile({ game, onEdit, onHide, onActions }: GameTileProps) {
  const router = useRouter();
  const displayTitle = game.customTitle || game.title;
  const colors = platformColors(game.platform);
  const isComplete = game.completionPercent === 100;

  const handleClick = () => {
    const params = new URLSearchParams({ id: game.gameId, profileId: game.profileId });
    const returnTo = getCurrentListReturnTo(game.platform);
    if (returnTo) params.set('returnTo', returnTo);
    router.push(`/${game.platform}/game?${params.toString()}`);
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
      className="game-tile group relative aspect-[2/3] cursor-pointer select-none overflow-hidden rounded-[15px] border border-white/[0.075] bg-[#0f131b] shadow-[0_10px_24px_-16px_rgba(0,0,0,0.9)] transition-[transform,border-color,box-shadow] duration-300 hover:z-10 hover:-translate-y-0.5 hover:border-white/[0.16] hover:shadow-[0_20px_34px_-18px_rgba(0,0,0,0.95)] sm:rounded-[18px]"
    >
      {/* Artwork */}
      {game.capsuleImagePath ? (
        <img
          src={getImageUrl(game.capsuleImagePath)}
          alt={game.title}
          className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={(e) => handleImageError(e, game.title)}
        />
      ) : (
        <div
          aria-hidden="true"
          className="surface-grid absolute inset-0 flex items-center justify-center"
          style={{
            background: `linear-gradient(145deg, rgb(${colors.rgb} / 0.24), #10141d 58%)`,
          }}
        >
          <span className="text-4xl font-[750] tracking-tight text-white/15 sm:text-5xl">
            {displayTitle.charAt(0).toUpperCase()}
          </span>
        </div>
      )}

      {/* Scrim keeps the overlay readable on bright cover art */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#05070b] via-[#05070b]/20 to-transparent"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-black/45 to-transparent"
      />

      {/* Completion chip */}
      <span
        className={`absolute left-1.5 top-1.5 z-[5] inline-flex h-[22px] items-center rounded-full border border-white/10 bg-[#0b0e14]/80 px-2 text-[10px] font-bold tracking-tight sm:left-2 sm:top-2 sm:h-6 sm:px-2.5 sm:text-[11px] ${
          isComplete ? 'text-emerald-300' : 'text-white'
        }`}
      >
        {game.completionPercent}%
      </span>

      {/* Desktop quick actions */}
      {onEdit && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onEdit(); }}
          className="absolute left-2 top-2 z-10 hidden h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-[#0b0e14]/85 text-white/75 opacity-0 transition hover:bg-black/90 hover:text-white focus-visible:opacity-100 group-hover:opacity-100 md:inline-flex"
          aria-label="Edit game"
        >
          <PencilIcon className="h-3.5 w-3.5" />
        </button>
      )}
      {onHide && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onHide(); }}
          className={`absolute top-2 z-10 hidden h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-[#0b0e14]/85 text-white/75 opacity-0 transition hover:bg-black/90 hover:text-white focus-visible:opacity-100 group-hover:opacity-100 md:inline-flex ${
            onEdit ? 'left-11' : 'left-2'
          }`}
          aria-label={game.isHidden ? 'Unhide game' : 'Hide game'}
          title={game.isHidden ? 'Unhide game' : 'Hide game'}
        >
          {game.isHidden ? <EyeIcon className="h-4 w-4" /> : <EyeOffIcon className="h-4 w-4" />}
        </button>
      )}

      {/* Mobile options: generous invisible hit area around a quiet visual control */}
      {onActions && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onActions(); }}
          className="absolute right-0 top-0 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full text-white focus-visible:outline-none md:hidden"
          aria-label={`Game options for ${displayTitle}`}
          aria-haspopup="dialog"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-[#0b0e14]/80 text-white/80 active:bg-black/80">
            <EllipsisIcon className="h-3.5 w-3.5" />
          </span>
        </button>
      )}

      {/* Title and count live on the artwork so every card stays a true square */}
      <div className="absolute inset-x-0 bottom-0 z-[2] flex flex-col gap-1 px-2 pb-2.5 pr-1.5 sm:gap-1.5 sm:px-3 sm:pb-3">
        <h3 className="game-tile-title line-clamp-2 text-[11px] font-semibold leading-[1.2] tracking-[-0.01em] text-white sm:text-xs md:text-[13px]">
          {displayTitle}
        </h3>
        <span className="tabular inline-flex items-center gap-1.5 text-[9px] font-medium leading-none text-white/65 sm:text-[10px]">
          {game.achievementsUnlocked} / {game.achievementsTotal}
        </span>
      </div>

      {/* Progress edge */}
      <div className="absolute inset-x-0 bottom-0 z-[3] h-[3px] bg-white/10">
        <div
          className="h-full transition-all duration-500"
          style={{
            width: `${Math.min(100, Math.max(0, game.completionPercent))}%`,
            backgroundColor: colors.accent,
          }}
        />
      </div>
    </div>
  );
}
