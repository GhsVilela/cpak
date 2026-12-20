'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiClient } from '../../../services/apiClient';
import AchievementRarity from '../../../components/AchievementRarity';
import {
  DetailBackButton,
  DetailErrorState,
  DetailGroupSection,
  DetailLoading,
  DetailRow,
  DetailSectionHeading,
  GameDetailHero,
} from '../../../components/GameDetailParts';
import { LockIcon, UnlockedCheckIcon } from '../../../components/icons';
import { isPlatformListUrl } from '../../../lib/navigation';
import { getImageUrl, handleImageError } from '../../../services/imageUrl';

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
  currentGamerscore?: number;
  maxGamerscore?: number;
  lastPlayed?: string;
  playTimeMinutes?: number;
  /** Mythic achievement support / status (Xbox, Oct 2026 update). */
  isMythic?: boolean;
  baseGameAchievementsTotal?: number;
  baseGameAchievementsUnlocked?: number;
  hasAchievementGroups?: boolean;
  heroImagePath?: string | null;
  capsuleImagePath?: string | null;
  iconImagePath?: string | null;
}

interface Achievement {
  _id: string;
  achievementId: string;
  name: string;
  description?: string;
  unlockedAt?: string;
  /** Xbox stores the same icon URL for locked/unlocked — CSS handles grayscale */
  iconPath?: string;
  iconGrayPath?: string;
  gamerscore?: number;
  /** Global unlock percentage from Xbox rarity data (Xbox One/Series only). */
  globalPercent?: number;
  /** Platform rarity label ("Rare" / "Common"). */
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

function AchievementCard({ achievement, locked = false }: { achievement: Achievement; locked?: boolean }) {
  const iconPath = locked
    ? achievement.iconGrayPath ?? achievement.iconPath
    : achievement.iconPath ?? achievement.iconGrayPath;

  return (
    <DetailRow
      locked={locked}
      icon={
        iconPath ? (
          <img
            src={getImageUrl(iconPath)}
            alt={achievement.name}
            className={`h-full w-full object-cover ${locked && !achievement.iconGrayPath ? 'grayscale' : ''}`}
            loading="lazy"
            onError={(e) => handleImageError(e, achievement.name)}
          />
        ) : locked ? (
          <LockIcon className="h-5 w-5 text-ink-subtle" />
        ) : (
          <UnlockedCheckIcon className="h-7 w-7 text-ink-subtle" />
        )
      }
      title={achievement.name}
      titleMeta={
        achievement.gamerscore !== undefined && achievement.gamerscore > 0 ? (
          <span
            className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold leading-none ${
              locked
                ? 'border-white/[0.06] bg-white/[0.04] text-ink-subtle'
                : 'border-white/[0.1] bg-white/[0.07] text-page-accent'
            }`}
          >
            {achievement.gamerscore}{locked ? 'G' : ' G'}
          </span>
        ) : undefined
      }
      description={achievement.description}
      rarity={
        <AchievementRarity
          globalPercent={achievement.globalPercent}
          rarityCategory={achievement.rarityCategory}
          muted={locked}
          platform="xbox"
        />
      }
      unlockedAt={locked ? undefined : achievement.unlockedAt}
    />
  );
}

interface AchievementGroup {
  id: string;
  name: string;
  order: number;
  items: Achievement[];
}

function groupAchievements(achievements: Achievement[]): AchievementGroup[] {
  const map = new Map<string, AchievementGroup>();
  for (const achievement of achievements) {
    const id = achievement.groupId ?? '__default__';
    if (!map.has(id)) {
      map.set(id, {
        id,
        // Keep existing synced data readable: older rows used the longer label.
        name: achievement.groupName === 'DLC / Game Update'
          ? 'DLC / Update'
          : achievement.groupName ?? 'Base Game',
        order: achievement.groupOrder ?? 0,
        items: [],
      });
    }
    map.get(id)!.items.push(achievement);
  }
  return Array.from(map.values()).sort((a, b) => a.order - b.order);
}

function AchievementGroupSection({
  group,
  defaultOpen = false,
}: {
  group: AchievementGroup;
  defaultOpen?: boolean;
}) {
  const groupUnlocked = group.items.filter((a) => a.unlockedAt);
  const groupLocked = group.items.filter((a) => !a.unlockedAt);
  const percent = group.items.length > 0 ? Math.round((groupUnlocked.length / group.items.length) * 100) : 0;
  const totalGamerscore = group.items.reduce((total, achievement) => total + (achievement.gamerscore ?? 0), 0);
  const unlockedGamerscore = groupUnlocked.reduce((total, achievement) => total + (achievement.gamerscore ?? 0), 0);

  return (
    <DetailGroupSection
      title={group.name}
      percent={percent}
      defaultOpen={defaultOpen}
      summary={
        <span className="inline-flex items-center gap-2">
          <span
            className="rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[11px] font-bold text-page-accent"
            title="Gamerscore unlocked in this category"
          >
            {unlockedGamerscore.toLocaleString()} / {totalGamerscore.toLocaleString()} G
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
              {groupUnlocked.map((achievement) => (
                <AchievementCard key={achievement._id} achievement={achievement} />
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
              {groupLocked.map((achievement) => (
                <AchievementCard key={achievement._id} achievement={achievement} locked />
              ))}
            </div>
          </div>
        )}
      </div>
    </DetailGroupSection>
  );
}


function XboxGameDetailsPageContent() {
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
    setLoading(true);
    setError('');

    try {
      const queryParams = new URLSearchParams({ platform: 'xbox' });
      if (profileId) {
        queryParams.append('profileId', profileId);
      }

      const gameData = await apiClient.get<Game>(`/games/${id}?${queryParams.toString()}`);
      setGame(gameData);

      const achievementsData = await apiClient.get<Achievement[]>(
        `/achievements?gameId=${gameData._id}`
      );
      setAchievements(achievementsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load game details');
    } finally {
      setLoading(false);
    }
  };

  const backHref =
    isPlatformListUrl(returnTo, 'xbox')
      ? returnTo
      : profileId
        ? `/xbox?profileId=${profileId}`
        : '/xbox';

  if (loading) {
    return <DetailLoading />;
  }

  if (error || !game) {
    return <DetailErrorState message={error || 'Game not found'} onBack={() => router.push(backHref)} />;
  }

  const unlockedAchievements = achievements.filter((a) => a.unlockedAt);
  const lockedAchievements = achievements.filter((a) => !a.unlockedAt);
  const groups = groupAchievements(achievements);
  const supportsMythic =
    !!game.isMythic ||
    (game.baseGameAchievementsTotal ?? 0) > 0 ||
    !!game.hasAchievementGroups;
  const showGroups = groups.length > 0 && (supportsMythic || groups.length > 1);
  const expandSingleGroup = groups.length === 1;

  const stats: { label: string; value: React.ReactNode; warning?: boolean; title?: string }[] = [
    {
      label: 'Achievements',
      value: (
        <>
          {game.achievementsUnlocked} / {game.achievementsTotal}
        </>
      ),
    },
  ];

  if (game.maxGamerscore !== undefined && game.maxGamerscore > 0) {
    stats.push({
      label: 'Gamerscore',
      value: (
        <>
          {(game.currentGamerscore ?? 0).toLocaleString()} / {game.maxGamerscore.toLocaleString()}
        </>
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
  if (game.playTimeMinutes !== undefined && game.playTimeMinutes > 0) {
    stats.push({ label: 'Time Played', value: formatPlaytime(game.playTimeMinutes) });
  }
  if (game.devices && game.devices.length > 0) {
    stats.push({ label: 'Platforms', value: game.devices.join(', ') });
  }

  return (
    <div data-platform="xbox" className="mx-auto max-w-5xl">
      <DetailBackButton onClick={() => router.push(backHref)} />

      <GameDetailHero
        platform="xbox"
        title={game.customTitle || game.title}
        completionPercent={game.completionPercent}
        heroImagePath={game.heroImagePath}
        capsuleImagePath={game.capsuleImagePath}
        iconImagePath={game.iconImagePath}
        stats={stats}
      />

      {/* Achievements list. Mythic-enabled games are split into Base Game and
          DLC/Game Update groups; other games keep the flat unlocked/locked list. */}
      <div className="space-y-5">
        {showGroups ? (
          groups.map((group) => (
            <AchievementGroupSection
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
                  {unlockedAchievements.map((achievement) => (
                    <AchievementCard key={achievement._id} achievement={achievement} />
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
                  {lockedAchievements.map((achievement) => (
                    <AchievementCard key={achievement._id} achievement={achievement} locked />
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {achievements.length === 0 && (
          <div className="panel px-6 py-12 text-center text-sm text-ink-subtle">
            <p>No achievements found for this game.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function XboxGameDetailsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-ink-subtle">Loading...</div>}>
      <XboxGameDetailsPageContent />
    </Suspense>
  );
}
