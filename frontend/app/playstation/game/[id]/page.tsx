'use client';

import { use, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiClient } from '../../../../services/apiClient';
import TrophyIcon from '../../../../components/TrophyIcon';
import TrophyCounts from '../../../../components/TrophyCounts';
import AchievementRarity from '../../../../components/AchievementRarity';
import {
  DetailBackButton,
  DetailErrorState,
  DetailGroupSection,
  DetailLoading,
  DetailRow,
  DetailSectionHeading,
  GameDetailHero,
} from '../../../../components/GameDetailParts';
import { LockIcon } from '../../../../components/icons';
import { isPlatformListUrl } from '../../../../lib/navigation';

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
  heroImagePath?: string | null;
  capsuleImagePath?: string | null;
  iconImagePath?: string | null;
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
  const iconPath = locked
    ? trophy.iconGrayPath ?? trophy.iconPath
    : trophy.iconPath ?? trophy.iconGrayPath;
  const displayName = trophy.isHidden && trophy.name === 'Hidden Trophy' ? 'Hidden Trophy' : trophy.name;

  return (
    <DetailRow
      locked={locked}
      icon={
        iconPath ? (
          <img
            src={`/api/icons/${iconPath}`}
            alt={trophy.isHidden ? 'Hidden Trophy' : trophy.name}
            className={`h-full w-full object-cover ${locked && !trophy.iconGrayPath ? 'grayscale' : ''}`}
            loading="lazy"
          />
        ) : locked ? (
          <LockIcon className="h-5 w-5 text-ink-subtle" />
        ) : (
          <TrophyIcon grade={trophy.trophyGrade ?? 'bronze'} size={24} />
        )
      }
      title={displayName}
      titleMeta={
        trophy.trophyGrade ? (
          <TrophyIcon grade={trophy.trophyGrade} size={16} muted={locked} />
        ) : undefined
      }
      description={trophy.description && !trophy.isHidden ? trophy.description : undefined}
      extra={
        trophy.isHidden && !trophy.unlockedAt ? (
          <p className="mt-1 text-xs italic text-ink-subtle">Secret trophy</p>
        ) : undefined
      }
      rarity={
        <AchievementRarity
          globalPercent={trophy.globalPercent}
          rarityCategory={trophy.rarityCategory}
          muted={locked}
          platform="playstation"
        />
      }
      unlockedAt={locked ? undefined : trophy.unlockedAt}
    />
  );
}

function TrophyGroupSection({
  group,
  defaultOpen = false,
}: {
  group: TrophyGroup;
  defaultOpen?: boolean;
}) {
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
    <DetailGroupSection
      title={group.name}
      percent={percent}
      defaultOpen={defaultOpen}
      summary={
        <span className="inline-flex items-center gap-2">
          <span
            className="inline-flex items-center rounded-full border border-white/[0.07] bg-white/[0.035] px-2 py-0.5"
            title="Trophies unlocked in this category"
          >
            <TrophyCounts
              platinum={unlockedTotals.platinum}
              gold={unlockedTotals.gold}
              silver={unlockedTotals.silver}
              bronze={unlockedTotals.bronze}
              showPlatinum={hasPlatinumTrophy}
              size={12}
              className="text-[11px] font-semibold text-ink-muted"
            />
          </span>
          <span>{groupUnlocked.length} / {group.items.length}</span>
        </span>
      }
    >
      <div className="space-y-4">
        {groupUnlocked.length > 0 && (
          <div>
            <h3 className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-subtle">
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
            <h3 className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-subtle">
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
    </DetailGroupSection>
  );
}

// Make this page dynamic (not static)
export const dynamic = 'force-dynamic';
export default function PlayStationGameDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();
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
    return <DetailLoading />;
  }

  if (error || !game) {
    return <DetailErrorState message={error || 'Game not found'} onBack={() => router.push(backHref)} />;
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

  const stats: { label: string; value: React.ReactNode; warning?: boolean; title?: string }[] = [
    {
      label: 'Trophies',
      value: (
        <>
          {game.achievementsUnlocked} / {game.achievementsTotal}
        </>
      ),
    },
  ];

  if (hasTrophyCounts) {
    stats.push({
      label: 'Grades',
      value: (
        <TrophyCounts
          platinum={game.trophyPlatinum}
          gold={game.trophyGold}
          silver={game.trophySilver}
          bronze={game.trophyBronze}
          showPlatinum={gameHasPlatinum}
          size={14}
          className="text-[13px] font-semibold text-ink sm:text-sm"
        />
      ),
    });
  }
  if (game.lastPlayed) {
    stats.push({
      label: 'Last Played',
      value: formatLastPlayed(game.lastPlayed),
      title: new Date(game.lastPlayed).toLocaleString(),
    });
  }
  if (game.playTimeMinutes != null && game.playTimeMinutes > 0) {
    stats.push({ label: 'Time Played', value: formatPlaytime(game.playTimeMinutes) });
  }
  if (game.devices && game.devices.length > 0) {
    stats.push({ label: 'Platforms', value: game.devices.join(', ') });
  }

  return (
    <div data-platform="playstation" className="mx-auto max-w-5xl">
      <DetailBackButton onClick={() => router.push(backHref)} />

      <GameDetailHero
        platform="playstation"
        title={game.customTitle || game.title}
        completionPercent={game.completionPercent}
        heroImagePath={game.heroImagePath}
        capsuleImagePath={game.capsuleImagePath}
        iconImagePath={game.iconImagePath}
        stats={stats}
      />

      {/* Trophy list */}
      <div className="space-y-5">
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
            {unlockedAchievements.length > 0 && (
              <section>
                <DetailSectionHeading>
                  Unlocked ({unlockedAchievements.length})
                </DetailSectionHeading>
                <div className="space-y-2">
                  {unlockedAchievements.map((trophy) => (
                    <TrophyCard key={trophy._id} trophy={trophy} />
                  ))}
                </div>
              </section>
            )}

            {lockedAchievements.length > 0 && (
              <section>
                <DetailSectionHeading muted>
                  Locked ({lockedAchievements.length})
                </DetailSectionHeading>
                <div className="space-y-2">
                  {lockedAchievements.map((trophy) => (
                    <TrophyCard key={trophy._id} trophy={trophy} locked />
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {achievements.length === 0 && (
          <div className="panel px-6 py-12 text-center text-sm text-ink-subtle">
            <p>No trophies found for this game.</p>
          </div>
        )}
      </div>
    </div>
  );
}
