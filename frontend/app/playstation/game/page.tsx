'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiClient } from '../../../services/apiClient';
import TrophyIcon from '../../../components/TrophyIcon';
import TrophyCounts from '../../../components/TrophyCounts';
import AchievementRarity from '../../../components/AchievementRarity';
import { isPlatformListUrl } from '../../../lib/navigation';

interface Game {
  _id: string;
  gameId: string;
  title: string;
  customTitle?: string;
  achievementsTotal: number;
  achievementsUnlocked: number;
  completionPercent: number;
  platform: string;
  devices?: string[];
  lastPlayed?: string | null;
  playTimeMinutes?: number | null;
  trophyBronze?: number | null;
  trophySilver?: number | null;
  trophyGold?: number | null;
  trophyPlatinum?: number | null;
  /** PlayStation: true when the game defines a Platinum trophy. */
  hasPlatinum?: boolean;
  hasAchievementGroups?: boolean;
}

interface Achievement {
  _id: string;
  achievementId: string;
  name: string;
  description?: string | null;
  unlockedAt?: string | null;
  iconPath?: string | null;
  iconGrayPath?: string | null;
  trophyGrade?: 'bronze' | 'silver' | 'gold' | 'platinum' | null;
  isHidden?: boolean;
  gamerscore?: number | null;
  /** Percentage of PSN users who earned this trophy. */
  globalPercent?: number;
  /** Platform rarity label: Ultra Rare, Very Rare, Rare, Common. */
  rarityCategory?: string;
  groupId?: string;
  groupName?: string;
  groupOrder?: number;
}

function formatLastPlayed(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - date.getTime()) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} week${Math.floor(diffDays / 7) === 1 ? '' : 's'} ago`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)} month${Math.floor(diffDays / 30) === 1 ? '' : 's'} ago`;
  return date.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatPlaytime(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

interface TrophyGroup {
  id: string;
  name: string;
  order: number;
  items: Achievement[];
}

function sortPlatinumFirst(achievements: Achievement[]): Achievement[] {
  return [...achievements].sort((a, b) => {
    const aPriority = a.trophyGrade === 'platinum' ? 0 : 1;
    const bPriority = b.trophyGrade === 'platinum' ? 0 : 1;
    return aPriority - bPriority;
  });
}

function groupTrophies(achievements: Achievement[]): TrophyGroup[] {
  const map = new Map<string, TrophyGroup>();
  for (const achievement of achievements) {
    const id = achievement.groupId ?? '__default__';
    if (!map.has(id)) {
      map.set(id, {
        id,
        name: achievement.groupName ?? 'Base Game',
        order: achievement.groupOrder ?? 0,
        items: [],
      });
    }
    map.get(id)!.items.push(achievement);
  }
  return Array.from(map.values()).sort((a, b) => a.order - b.order);
}

function TrophyCard({ trophy, locked = false }: { trophy: Achievement; locked?: boolean }) {
  if (locked) {
    return (
      <div className="flex items-center gap-4 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-muted)] p-4 opacity-70 transition-colors">
        <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black/30">
          {/* PSN stores a single icon URL; lock state uses CSS grayscale */}
          {trophy.iconPath || trophy.iconGrayPath ? (
            <img
              src={`/api/icons/${trophy.iconGrayPath ?? trophy.iconPath}`}
              alt={trophy.isHidden ? 'Hidden Trophy' : trophy.name}
              className="h-full w-full object-cover grayscale"
            />
          ) : (
            <span className="text-2xl">🔒</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold text-gray-400">
              {trophy.isHidden && trophy.name === 'Hidden Trophy' ? 'Hidden Trophy' : trophy.name}
            </h3>
            {trophy.trophyGrade && <TrophyIcon grade={trophy.trophyGrade} size={18} muted={locked} />}
          </div>
          {trophy.description && !trophy.isHidden && (
            <p className="mt-1 text-sm text-gray-500">{trophy.description}</p>
          )}
          {trophy.isHidden && !trophy.unlockedAt && (
            <p className="mt-1 text-sm italic text-gray-600">Secret trophy</p>
          )}
          <AchievementRarity
            globalPercent={trophy.globalPercent}
            rarityCategory={trophy.rarityCategory}
            muted
            platform="playstation"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black/30">
        {trophy.iconPath ? (
          <img
            src={`/api/icons/${trophy.iconPath}`}
            alt={trophy.name}
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="text-2xl">🏆</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-semibold">{trophy.name}</h3>
          {trophy.trophyGrade && <TrophyIcon grade={trophy.trophyGrade} size={18} />}
        </div>
        {trophy.description && (
          <p className="mt-1 text-sm text-gray-400">{trophy.description}</p>
        )}
        <AchievementRarity
          globalPercent={trophy.globalPercent}
          rarityCategory={trophy.rarityCategory}
          platform="playstation"
        />
        {trophy.unlockedAt && (
          <p className="mt-2 text-xs text-gray-500">
            Unlocked: {new Date(trophy.unlockedAt).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' })}
          </p>
        )}
      </div>
    </div>
  );
}

function TrophyGroupSection({
  group,
  defaultOpen = false,
}: {
  group: TrophyGroup;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const groupUnlocked = sortPlatinumFirst(group.items.filter((a) => a.unlockedAt));
  const groupLocked = group.items.filter((a) => !a.unlockedAt);
  const percent = group.items.length > 0 ? Math.round((groupUnlocked.length / group.items.length) * 100) : 0;
  const unlockedTotals = groupUnlocked.reduce(
    (acc, trophy) => {
      if (trophy.trophyGrade) acc[trophy.trophyGrade] += 1;
      return acc;
    },
    { bronze: 0, silver: 0, gold: 0, platinum: 0 },
  );
  const hasPlatinumTrophy = group.items.some((trophy) => trophy.trophyGrade === 'platinum');

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] transition-colors">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-4 p-4 text-left transition-colors hover:bg-[var(--surface-raised)]"
      >
        <span className={`text-xs text-gray-400 transition-transform ${open ? 'rotate-90' : ''}`}>▶</span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              className="min-w-0 truncate text-lg font-semibold text-[var(--playstation-accent)]"
              title={group.name}
            >
              {group.name}
            </span>
          </span>
          <span className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span
              className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5"
              title="Trophies unlocked in this category"
            >
              <TrophyCounts
                platinum={unlockedTotals.platinum}
                gold={unlockedTotals.gold}
                silver={unlockedTotals.silver}
                bronze={unlockedTotals.bronze}
                showPlatinum={hasPlatinumTrophy}
                size={12}
                className="text-[11px] font-semibold text-gray-300"
              />
            </span>
            <span className="text-sm text-gray-400">
              {groupUnlocked.length} / {group.items.length}
            </span>
          </span>
          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[var(--border-muted)]">
            <span
              className="block h-full rounded-full bg-[var(--playstation-accent)] transition-all"
              style={{ width: `${percent}%` }}
            />
          </span>
        </span>
      </button>

      {open && (
        <div className="space-y-4 border-t border-[var(--border-muted)] px-4 pb-4 pt-4">
          {groupUnlocked.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
                Unlocked ({groupUnlocked.length})
              </h3>
              <div className="space-y-2">
                {groupUnlocked.map((trophy) => (
                  <TrophyCard key={trophy._id} trophy={trophy} />
                ))}
              </div>
            </div>
          )}
          {groupLocked.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                Locked ({groupLocked.length})
              </h3>
              <div className="space-y-2">
                {groupLocked.map((trophy) => (
                  <TrophyCard key={trophy._id} trophy={trophy} locked />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PlayStationGameDetailsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = searchParams.get('id') ?? '';
  const profileId = searchParams.get('profileId');
  const returnTo = searchParams.get('returnTo');
  const [game, setGame] = useState<Game | null>(null);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  useEffect(() => {
    loadGameDetails();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, profileId]);

  const loadGameDetails = async () => {
    if (!id) {
      setError('Game not found');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const queryParams = new URLSearchParams({ platform: 'playstation' });
      if (profileId) queryParams.append('profileId', profileId);

      const gameData = await apiClient.get<Game>(`/games/${id}?${queryParams.toString()}`);
      setGame(gameData);

      const achievementsData = await apiClient.get<Achievement[]>(
        `/achievements?gameId=${gameData._id}${profileId ? `&profileId=${profileId}` : ''}`
      );
      setAchievements(achievementsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load game details');
    } finally {
      setLoading(false);
    }
  };

  const backHref =
    isPlatformListUrl(returnTo, 'playstation')
      ? returnTo
      : profileId
        ? `/playstation?profileId=${profileId}`
        : '/playstation';

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl">
        <p className="text-gray-400">Loading game details...</p>
      </div>
    );
  }

  if (error || !game) {
    return (
      <div className="mx-auto max-w-4xl">
        <div className="mb-4 rounded-xl border border-red-500/50 bg-red-900/20 px-4 py-3 text-red-400">
          {error || 'Game not found'}
        </div>
        <button
          onClick={() => router.push(backHref)}
          className="text-[var(--playstation-accent)] hover:underline"
        >
          ← Back to games
        </button>
      </div>
    );
  }

  const unlockedAchievements = sortPlatinumFirst(achievements.filter((a) => a.unlockedAt));
  const lockedAchievements = achievements.filter((a) => !a.unlockedAt);
  const groups = groupTrophies(achievements);
  const showGroups = !!game.hasAchievementGroups && groups.length > 0;
  const expandSingleGroup = groups.length === 1;
  const gameHasPlatinum =
    game.hasPlatinum === true || achievements.some((trophy) => trophy.trophyGrade === 'platinum');
  const hasTrophyCounts =
    game.trophyPlatinum != null ||
    game.trophyGold != null ||
    game.trophySilver != null ||
    game.trophyBronze != null;

  return (
    <div className="mx-auto max-w-4xl">
      {/* Back button */}
      <button
        onClick={() => router.push(backHref)}
        className="mb-6 flex items-center gap-2 text-sm text-[var(--playstation-accent)] transition hover:underline"
      >
        <span>←</span> Back to games
      </button>

      {/* Game header */}
      <div className="relative mb-6 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-lg">
        <div
          className="absolute inset-x-0 top-0 h-1"
          style={{ background: 'linear-gradient(90deg, var(--playstation-accent), transparent)' }}
        />
        <h1 className="mb-4 text-3xl font-bold">{game.customTitle || game.title}</h1>
        <div className="flex flex-nowrap items-center gap-0 overflow-x-auto text-sm divide-x divide-[var(--border)]">
          <div className="shrink-0 whitespace-nowrap pr-5">
            <div className="text-xs uppercase tracking-wide text-gray-400">Trophies</div>
            <div className="mt-0.5 font-semibold">
              {game.achievementsUnlocked} / {game.achievementsTotal}
            </div>
          </div>
          <div className="shrink-0 whitespace-nowrap px-5">
            <div className="text-xs uppercase tracking-wide text-gray-400">Completion</div>
            <div className="mt-0.5 font-semibold">{game.completionPercent}%</div>
          </div>
          {hasTrophyCounts && (
            <div className="shrink-0 whitespace-nowrap px-5">
              <div className="text-xs uppercase tracking-wide text-gray-400">Grades</div>
              <div className="mt-0.5">
                <TrophyCounts
                  platinum={game.trophyPlatinum}
                  gold={game.trophyGold}
                  silver={game.trophySilver}
                  bronze={game.trophyBronze}
                  showPlatinum={gameHasPlatinum}
                  size={14}
                  className="text-sm font-semibold"
                />
              </div>
            </div>
          )}
          {/* Conditionally render last played — omit when null */}
          {game.lastPlayed && (
            <div className="shrink-0 whitespace-nowrap px-5">
              <div className="text-xs uppercase tracking-wide text-gray-400">Last Played</div>
              <div className="mt-0.5 font-semibold" title={new Date(game.lastPlayed).toLocaleString()}>
                {formatLastPlayed(game.lastPlayed)}
              </div>
            </div>
          )}
          {/* Conditionally render play time — omit when null */}
          {game.playTimeMinutes != null && game.playTimeMinutes > 0 && (
            <div className="shrink-0 whitespace-nowrap px-5">
              <div className="text-xs uppercase tracking-wide text-gray-400">Time Played</div>
              <div className="mt-0.5 font-semibold">{formatPlaytime(game.playTimeMinutes)}</div>
            </div>
          )}
          {game.devices && game.devices.length > 0 && (
            <div className="shrink-0 whitespace-nowrap pl-5">
              <div className="text-xs uppercase tracking-wide text-gray-400">Platforms</div>
              <div className="mt-0.5 font-semibold">{game.devices.join(', ')}</div>
            </div>
          )}
        </div>
        <div className="mt-4 h-3 overflow-hidden rounded-full bg-[var(--border-muted)]">
          <div
            className="h-full bg-[var(--playstation-accent)] transition-all"
            style={{ width: `${game.completionPercent}%` }}
          />
        </div>
      </div>

      {/* Trophy list */}
      <div className="space-y-6">
        {showGroups ? (
          groups.map((group) => (
            <TrophyGroupSection
              key={group.id}
              group={group}
              defaultOpen={expandSingleGroup}
            />
          ))
        ) : (
          <>
            {/* Unlocked trophies */}
            {unlockedAchievements.length > 0 && (
              <div>
                <h2 className="mb-4 text-xl font-semibold text-[var(--playstation-accent)]">
                  Unlocked ({unlockedAchievements.length})
                </h2>
                <div className="space-y-2">
                  {unlockedAchievements.map((trophy) => (
                    <TrophyCard key={trophy._id} trophy={trophy} />
                  ))}
                </div>
              </div>
            )}

            {/* Locked trophies */}
            {lockedAchievements.length > 0 && (
              <div>
                <h2 className="mb-4 text-xl font-semibold text-gray-400">
                  Locked ({lockedAchievements.length})
                </h2>
                <div className="space-y-2">
                  {lockedAchievements.map((trophy) => (
                    <TrophyCard key={trophy._id} trophy={trophy} locked />
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* Empty state */}
        {achievements.length === 0 && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] py-12 text-center text-gray-400">
            <p>No trophies found for this game.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PlayStationGameDetailsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl">
          <p className="text-gray-400">Loading game details...</p>
        </div>
      }
    >
      <PlayStationGameDetailsPageContent />
    </Suspense>
  );
}
