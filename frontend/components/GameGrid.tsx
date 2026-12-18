'use client';

import { useState } from 'react';
import GameTile from './GameTile';
import GameListItem from './GameListItem';
import GameHeroCard from './GameHeroCard';
import GameEditModal from './GameEditModal';
import GameActionsSheet from './GameActionsSheet';
import { apiClient } from '../services/apiClient';
import type { ViewMode } from './ViewModeSelector';
import { GamepadIcon } from './icons';

interface Game {
  _id: string;
  gameId: string;
  title: string;
  customTitle?: string;
  platform: 'steam' | 'xbox' | 'playstation';
  achievementsTotal: number;
  achievementsUnlocked: number;
  completionPercent: number;
  capsuleImagePath?: string;
  iconImagePath?: string;
  heroImagePath?: string;
  profileId: string;
  currentGamerscore?: number;
  maxGamerscore?: number;
  trophyBronze?: number;
  trophySilver?: number;
  trophyGold?: number;
  trophyPlatinum?: number;
  /** PlayStation: true when the game defines a Platinum trophy. */
  hasPlatinum?: boolean;
  /** Xbox: true when the game's Mythic achievement has been earned. */
  isMythic?: boolean;
  /** True when achievements/trophies are split into base-game and DLC sets. */
  hasAchievementGroups?: boolean;
  /** Steam: number of achievements in the base-game set. */
  baseGameAchievementsTotal?: number;
  /** Steam: number of base-game achievements unlocked. */
  baseGameAchievementsUnlocked?: number;
  isHidden?: boolean;
}

interface GameGridProps {
  games: Game[];
  loading?: boolean;
  emptyMessage?: string;
  viewMode?: ViewMode;
  onGamesUpdated?: () => void;
}

export default function GameGrid({ games, loading = false, emptyMessage = 'No games found', viewMode = 'capsule', onGamesUpdated }: GameGridProps) {
  const [editingGame, setEditingGame] = useState<Game | null>(null);
  const [actionGame, setActionGame] = useState<Game | null>(null);

  const handleHide = async (game: Game) => {
    await apiClient.patch(`/games/${game._id}/hidden`, {});
    onGamesUpdated?.();
  };

  const handleSheetEdit = () => {
    if (!actionGame) return;
    setEditingGame(actionGame);
    setActionGame(null);
  };

  const handleSheetHide = () => {
    if (!actionGame) return;
    const game = actionGame;
    setActionGame(null);
    void handleHide(game);
  };

  const handleSave = async (updates: { customTitle?: string | null; images?: { type: string; file: File }[]; deleteImages?: string[] }) => {
    if (!editingGame) return;

    if (updates.customTitle !== undefined) {
      await apiClient.patch(`/games/${editingGame._id}`, { customTitle: updates.customTitle });
    }

    if (updates.deleteImages) {
      for (const imageType of updates.deleteImages) {
        await apiClient.delete(`/games/${editingGame._id}/images/${imageType}`);
      }
    }

    if (updates.images) {
      for (const img of updates.images) {
        const formData = new FormData();
        formData.append('image', img.file);
        await fetch(`/api/games/${editingGame._id}/images/${img.type}`, {
          method: 'PATCH',
          body: formData,
        }).then((res) => {
          if (!res.ok) return res.json().then((e) => { throw new Error(e.error || 'Upload failed'); });
        });
      }
    }

    onGamesUpdated?.();
  };

  const actionsSheet = actionGame ? (
    <GameActionsSheet
      title={actionGame.customTitle || actionGame.title}
      isHidden={actionGame.isHidden}
      onEdit={handleSheetEdit}
      onHide={handleSheetHide}
      onClose={() => setActionGame(null)}
    />
  ) : null;

  if (loading) {
    const skeletonGrid =
      viewMode === 'list'
        ? 'space-y-2'
        : viewMode === 'hero'
          ? 'grid grid-cols-1 gap-3.5 md:grid-cols-2'
          : 'grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 md:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7';

    return (
      <div className={skeletonGrid} aria-label="Loading games" aria-busy="true">
        {[...Array(viewMode === 'hero' ? 4 : viewMode === 'list' ? 8 : 18)].map((_, i) => (
          <div
            key={i}
            className={`animate-pulse overflow-hidden border border-white/[0.04] bg-white/[0.035] ${
              viewMode === 'list'
                ? 'flex h-[68px] items-center gap-3 rounded-2xl p-3'
                : viewMode === 'hero'
                  ? 'aspect-[16/9] rounded-[20px] sm:aspect-[16/7]'
                  : 'aspect-square rounded-[15px] sm:rounded-[18px]'
            }`}
          >
            {viewMode === 'list' && (
              <>
                <div className="h-11 w-11 shrink-0 rounded-xl bg-white/[0.055]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-2/5 rounded-full bg-white/[0.07]" />
                  <div className="h-2.5 w-1/4 rounded-full bg-white/[0.05]" />
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    );
  }

  if (games.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/[0.09] bg-white/[0.018] px-6 py-14 text-center sm:py-20">
        <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.07] bg-white/[0.035] text-ink-subtle">
          <GamepadIcon className="h-5 w-5" />
        </span>
        <p className="max-w-sm text-sm font-medium text-ink-muted">{emptyMessage}</p>
      </div>
    );
  }

  if (viewMode === 'list') {
    return (
      <>
        <div className="space-y-2">
          {games.map((game) => (
            <GameListItem
              key={game._id}
              game={game}
              onEdit={() => setEditingGame(game)}
              onHide={() => handleHide(game)}
              onActions={() => setActionGame(game)}
            />
          ))}
        </div>
        {editingGame && <GameEditModal game={editingGame} onClose={() => setEditingGame(null)} onSave={handleSave} />}
        {actionsSheet}
      </>
    );
  }

  if (viewMode === 'hero') {
    return (
      <>
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {games.map((game) => (
            <GameHeroCard
              key={game._id}
              game={game}
              onEdit={() => setEditingGame(game)}
              onHide={() => handleHide(game)}
              onActions={() => setActionGame(game)}
            />
          ))}
        </div>
        {editingGame && <GameEditModal game={editingGame} onClose={() => setEditingGame(null)} onSave={handleSave} />}
        {actionsSheet}
      </>
    );
  }

  return (
    <>
      {/* Phones use three true-square covers; density scales up with the viewport. */}
      <div
        data-testid="game-grid"
        className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 md:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7"
      >
        {games.map((game) => (
          <GameTile
            key={game._id}
            game={game}
            onEdit={() => setEditingGame(game)}
            onHide={() => handleHide(game)}
            onActions={() => setActionGame(game)}
          />
        ))}
      </div>
      {editingGame && <GameEditModal game={editingGame} onClose={() => setEditingGame(null)} onSave={handleSave} />}
      {actionsSheet}
    </>
  );
}
