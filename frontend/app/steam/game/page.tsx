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
import { AlertTriangleIcon, LockIcon, UnlockedCheckIcon } from '../../../components/icons';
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
  lastPlayed?: string;
  playTimeMinutes?: number;
  ownershipSource?: 'owned' | 'family_shared' | 'played_history';
  achievementsFetchFailed?: boolean;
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
  iconPath?: string;
  iconGrayPath?: string;
  groupId?: string;
  groupName?: string;
  groupOrder?: number;
  /** Global unlock percentage (0–100). Below 10 is rare on Steam. */
  globalPercent?: number;
  /** Platform-provided rarity label when available. */
  rarityCategory?: string;
  /** Steam: whether the achievement can still be obtained. Missing = active. */
  availability?: 'active' | 'archived' | 'removed';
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

function getOwnershipSourceInfo(game: Game): { label: string; tooltip: string } | null {
  if (game.ownershipSource === 'family_shared') {
    return {
      label: 'Family Sharing',
      tooltip: 'This game is available through Steam Family Sharing.',
    };
  }

  if (game.ownershipSource === 'played_history') {
    if (game.achievementsFetchFailed) {
      return {
        label: 'Revoked License',
        tooltip: 'This game is in your play history, but achievement data could not be fetched. The license may have been revoked, refunded, or removed.',
      };
    }

    return {
      label: 'Play History',
      tooltip: 'This game is not in your owned library. It was found through play history and may be from a free weekend, trial, old family share, or removed license.',
    };
  }

  return null;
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
        name: achievement.groupName ?? 'Base Game',
        order: achievement.groupOrder ?? 0,
        items: [],
      });
    }
    map.get(id)!.items.push(achievement);
  }
  return Array.from(map.values()).sort((a, b) => a.order - b.order);
}

function GlobalPercent({ achievement, muted = false }: { achievement: Achievement; muted?: boolean }) {
  return (
    <AchievementRarity
      globalPercent={achievement.globalPercent}
      rarityCategory={achievement.rarityCategory}
      muted={muted}
      platform="steam"
    />
  );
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
      description={achievement.description}
      rarity={<GlobalPercent achievement={achievement} muted={locked} />}
      unlockedAt={locked ? undefined : achievement.unlockedAt}
    />
  );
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

  return (
    <DetailGroupSection
      title={group.name}
      percent={percent}
      summary={`${groupUnlocked.length} / ${group.items.length}`}
      defaultOpen={defaultOpen}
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

function ArchivedGroupSection({ achievements }: { achievements: Achievement[] }) {
  return (
    <DetailGroupSection
      title="Archived / Removed by developer"
      percent={0}
      summary={achievements.length}
      hideProgress
    >
      <p className="mb-4 px-1 text-xs leading-relaxed text-ink-subtle">
        These achievements can no longer be earned. They are kept because you unlocked them and are not counted toward completion.
      </p>
      <div className="space-y-2">
        {achievements.map((achievement) => (
          <AchievementCard key={achievement._id} achievement={achievement} />
        ))}
      </div>
    </DetailGroupSection>
  );
}

function GameDetailsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = searchParams.get('id') ?? '';
  const profileId = searchParams.get('profileId');
  const returnTo = searchParams.get('returnTo');
  const backHref =
    isPlatformListUrl(returnTo, 'steam')
      ? returnTo
      : profileId
        ? `/steam?profileId=${profileId}`
        : '/steam';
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
      // Build query parameters
      const params = new URLSearchParams({
        platform: 'steam',
      });
      
      if (profileId) {
        params.append('profileId', profileId);
      }

      // Fetch game details with profileId filter
      const gameData = await apiClient.get<Game>(`/games/${id}?${params.toString()}`);
      setGame(gameData);

      // Fetch achievements for this game using the MongoDB _id
      const achievementsData = await apiClient.get<Achievement[]>(`/achievements?gameId=${gameData._id}`);
      setAchievements(achievementsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load game details');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <DetailLoading />;
  }

  if (error || !game) {
    return <DetailErrorState message={error || 'Game not found'} onBack={() => router.push(backHref)} />;
  }

  const activeAchievements = achievements.filter(
    (a) => !a.availability || a.availability === 'active',
  );
  const archivedAchievements = achievements.filter(
    (a) => !!a.unlockedAt && (a.availability === 'archived' || a.availability === 'removed'),
  );
  const unlockedAchievements = activeAchievements.filter(a => a.unlockedAt);
  const lockedAchievements = activeAchievements.filter(a => !a.unlockedAt);
  const groups = groupAchievements(activeAchievements);
  const showGroups = !!game.hasAchievementGroups && groups.length > 0;
  const expandSingleGroup = groups.length === 1;
  const ownershipSourceInfo = getOwnershipSourceInfo(game);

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

  if (game.playTimeMinutes !== undefined && game.playTimeMinutes > 0) {
    stats.push({ label: 'Time Played', value: formatPlaytime(game.playTimeMinutes) });
  }
  if (game.lastPlayed) {
    stats.push({
      label: 'Last Played',
      value: formatLastPlayed(game.lastPlayed),
      title: new Date(game.lastPlayed).toLocaleString(),
    });
  }
  if (ownershipSourceInfo) {
    stats.push({
      label: 'Source',
      value: ownershipSourceInfo.label,
      warning: true,
      title: ownershipSourceInfo.tooltip,
    });
  }

  return (
    <div data-platform="steam" className="mx-auto max-w-5xl">
      <DetailBackButton onClick={() => router.push(backHref)} />

      <GameDetailHero
        platform="steam"
        title={game.customTitle || game.title}
        completionPercent={game.completionPercent}
        heroImagePath={game.heroImagePath}
        capsuleImagePath={game.capsuleImagePath}
        iconImagePath={game.iconImagePath}
        stats={stats}
      />

      {/* Warning banner for games with failed achievement fetch */}
      {game.achievementsFetchFailed && (
        <div className="notice notice-warning mb-6">
          <AlertTriangleIcon className="mt-0.5 h-[18px] w-[18px] shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold text-ink">Achievement data unavailable</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-200/75 sm:text-[13px]">
              This game appears in your play history but unlocked achievements could not be fetched.
              This usually happens when a game license has been revoked due to a refunded game, a limited-time free-to-play campaign, or no longer being part of a family sharing group.
              The game is still shown in your library for reference.
            </p>
          </div>
        </div>
      )}

      {/* Achievements list */}
      <div className="space-y-5">
        {showGroups ? (
          <>
            {groups.map((group) => (
              <AchievementGroupSection
                key={group.id}
                group={group}
                defaultOpen={expandSingleGroup}
              />
            ))}
            {archivedAchievements.length > 0 && (
              <ArchivedGroupSection achievements={archivedAchievements} />
            )}
          </>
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

            {/* Earned achievements that Steam no longer offers. These are shown
                for historical credit but excluded from totals/completion. */}
            {archivedAchievements.length > 0 && (
              <section>
                <DetailSectionHeading className="text-[var(--steam-accent)]">
                  Archived / Removed by developer ({archivedAchievements.length})
                </DetailSectionHeading>
                <p className="mb-3 text-xs leading-relaxed text-ink-subtle">
                  These achievements can no longer be earned. They are kept because you unlocked them and are not counted toward completion.
                </p>
                <div className="space-y-2">
                  {archivedAchievements.map((achievement) => (
                    <AchievementCard key={achievement._id} achievement={achievement} />
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {activeAchievements.length === 0 && archivedAchievements.length === 0 && (
          <div className="panel px-6 py-12 text-center text-sm text-ink-subtle">
            <p>No achievement data available for this game or sync is still in progress.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function GameDetailsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-ink-subtle">Loading...</div>}>
      <GameDetailsPageContent />
    </Suspense>
  );
}
