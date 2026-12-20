'use client';

import { useEffect, useState, Suspense, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiClient } from '../../services/apiClient';
import { fetchWithTimeout } from '../../services/fetchWithTimeout';
import ProfileSelector, { type SelectedProfileSummary } from '../../components/ProfileSelector';
import GameGrid from '../../components/GameGrid';
import GameToolbar from '../../components/GameToolbar';
import { StatsStrip, StatTile } from '../../components/StatsStrip';
import type { ViewMode } from '../../components/ViewModeSelector';
import Toast from '../../components/Toast';
import {
  InlineError,
  LibraryHeader,
  LibraryPagination,
  NoProfileEmpty,
  SyncProgressBanner,
} from '../../components/LibraryChrome';
import { AlertTriangleIcon, PencilIcon, RefreshIcon } from '../../components/icons';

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
  devices?: string[];
  /** True when the game's Mythic achievement has been earned. */
  isMythic?: boolean;
  isHidden?: boolean;
}

interface GamesResponse {
  data: Game[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
    totalCurrentGamerscore?: number;
    totalMaxGamerscore?: number;
    /** Total achievements unlocked for the filtered set of games. */
    totalAchievementsUnlocked?: number;
    /** Xbox's own Mythic achievement total for the profile. */
    mythicAchievementsUnlocked?: number;
  };
}

interface GameSummary {
  totalCurrentGamerscore?: number;
  totalAchievementsUnlocked?: number;
  mythicAchievementsUnlocked?: number;
}

interface SyncStatus {
  current?: {
    operationId: string;
    status: string;
    progress: number;
    message: string;
    phase?: string;
  };
  lastCompleted?: {
    completedAt: string;
    status: 'success' | 'failed';
    error?: string;
  };
}

interface BackupRestoreStatus {
  backup: {
    current: { jobId: string; status: string; progress: number; message: string } | null;
  };
  restore: {
    current: { jobId: string; status: string; progress: number; message: string } | null;
  };
}

interface XboxProfile {
  _id: string;
  profileId: string;
  displayName: string;
  platform: string;
  credentials?: {
    expiresAt?: string;
    tokenType?: string;
  };
}

const GENERATION_FILTERS = [
  { value: '', label: 'All Platforms' },
  { value: 'XboxSeries', label: 'Xbox Series X|S' },
  { value: 'XboxOne', label: 'Xbox One' },
  { value: 'Xbox360', label: 'Xbox 360' },
  { value: 'PC', label: 'PC' },
  { value: 'PlayAnywhere', label: 'Play Anywhere' },
  { value: 'ConsoleOnly', label: 'Console Only' },
];

function XboxPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [noProfiles, setNoProfiles] = useState(false);
  const [onlyCompleted, setOnlyCompleted] = useState(false);
  const [onlyMythic, setOnlyMythic] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [sortBy, setSortBy] = useState<string>('completionPercent');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [currentPage, setCurrentPage] = useState(() => {
    const page = Number(searchParams.get('page'));
    return Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
  });
  const [itemsPerPage, setItemsPerPage] = useState(() => {
    const perPage = Number(searchParams.get('perPage'));
    return [50, 100, 200, 500].includes(perPage) ? perPage : 100;
  });
  const [reloadTrigger, setReloadTrigger] = useState(0);
  const [generationFilter, setGenerationFilter] = useState('');
  const [totalCurrentGamerscore, setTotalCurrentGamerscore] = useState<number | undefined>(undefined);
  const [totalMaxGamerscore, setTotalMaxGamerscore] = useState<number | undefined>(undefined);
  // Persistent gamerscore values — unfiltered, only refreshed on profile/sync change
  const [baseGamerscore, setBaseGamerscore] = useState<number | undefined>(undefined);
  const [xbox360Gamerscore, setXbox360Gamerscore] = useState<number | undefined>(undefined);
  const [baseAchievementsUnlocked, setBaseAchievementsUnlocked] = useState<number | undefined>(undefined);
  const [xbox360AchievementsUnlocked, setXbox360AchievementsUnlocked] = useState<number | undefined>(undefined);
  const [mythicAchievements, setMythicAchievements] = useState<number | undefined>(undefined);
  // Profile whose base stats have finished loading, so the last-sync strip
  // never renders half-populated while base stats are still in flight.
  const [baseStatsProfileId, setBaseStatsProfileId] = useState<string | null>(null);
  const baseStatsRequestRef = useRef(0);
  const [selectedProfileId, setSelectedProfileId] = useState<string | undefined>(
    searchParams.get('profileId') || undefined
  );
  const [currentProfile, setCurrentProfile] = useState<SelectedProfileSummary | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<XboxProfile | null>(null);
  const [reAuthUrl, setReAuthUrl] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // View mode — persisted per-platform in localStorage
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('cpak-view-mode-xbox') as ViewMode) || 'capsule';
    }
    return 'capsule';
  });

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    localStorage.setItem('cpak-view-mode-xbox', mode);
  };

  // Sync status and polling
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [syncPollInterval, setSyncPollInterval] = useState<NodeJS.Timeout | null>(null);
  const lastSyncNotified = useRef<string | null>(null);
  const syncRequestInFlight = useRef(false);
  const syncPollRef = useRef<NodeJS.Timeout | null>(null);

  // Backup/Restore status (to block sync during backup/restore)
  const [backupRestoreStatus, setBackupRestoreStatus] = useState<BackupRestoreStatus | null>(null);
  const [backupRestorePollInterval, setBackupRestorePollInterval] = useState<NodeJS.Timeout | null>(null);

  // Toast state
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info') => {
    setToast({ message, type });
  };

  // Handle Xbox auth callback error/success from URL params
  useEffect(() => {
    const authError = searchParams.get('error');
    const authMessage = searchParams.get('message');
    if (authError) {
      const friendlyMessage = authMessage || 'Xbox authentication failed';
      showToast(friendlyMessage, 'error');
      // Clean up URL params
      const params = new URLSearchParams(searchParams.toString());
      params.delete('error');
      params.delete('message');
      const remaining = params.toString();
      router.replace(`/xbox${remaining ? `?${remaining}` : ''}`, { scroll: false });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Load selected profile details (to check token expiry)
  useEffect(() => {
    if (!selectedProfileId) return;
    apiClient.get<XboxProfile[]>('/profiles?platform=xbox').then((profiles) => {
      const found = profiles.find((p) => p._id === selectedProfileId);
      setSelectedProfile(found ?? null);
    }).catch(() => {/* ignore */});
  }, [selectedProfileId]);

  // Check if token is expired (T025 re-auth banner)
  const tokenExpired =
    selectedProfile?.credentials?.expiresAt &&
    new Date(selectedProfile.credentials.expiresAt) < new Date();

  // Fetch re-auth URL when token is expired
  useEffect(() => {
    if (!tokenExpired) return;
    apiClient.get<{ url: string }>('/auth/xbox/url').then((data) => {
      setReAuthUrl(data.url);
    }).catch(() => {/* ignore */});
  }, [tokenExpired]);

  // Clear profile-specific summary/status while switching profiles so stale
  // values cannot flash before the new profile's requests finish.
  useEffect(() => {
    setSyncStatus(null);
    setBaseGamerscore(undefined);
    setXbox360Gamerscore(undefined);
    setBaseAchievementsUnlocked(undefined);
    setXbox360AchievementsUnlocked(undefined);
    setMythicAchievements(undefined);
    setBaseStatsProfileId(null);
    lastSyncNotified.current = null;
  }, [selectedProfileId]);

  // Base stats only depend on the profile and completed syncs, not on the
  // current page/sort/filter state.
  useEffect(() => {
    if (!selectedProfileId) return;
    void loadBaseGamerscore(selectedProfileId);
    return () => {
      baseStatsRequestRef.current += 1;
    };
  }, [selectedProfileId, reloadTrigger]);

  useEffect(() => {
    if (selectedProfileId) {
      const savedOnlyCompleted = localStorage.getItem(`xbox_onlyCompleted_${selectedProfileId}`) === 'true';
      const savedOnlyMythic =
        !savedOnlyCompleted &&
        localStorage.getItem(`xbox_onlyMythic_${selectedProfileId}`) === 'true';
      const savedShowHidden = localStorage.getItem(`xbox_showHidden_${selectedProfileId}`) === 'true';
      const savedSortBy = localStorage.getItem(`xbox_sortBy_${selectedProfileId}`) || 'completionPercent';
      const savedSortOrder = (localStorage.getItem(`xbox_sortOrder_${selectedProfileId}`) || 'desc') as 'asc' | 'desc';
      const savedPerPage = Number(localStorage.getItem(`xbox_perPage_${selectedProfileId}`)) || 100;
      const savedGenFilter = localStorage.getItem(`xbox_generationFilter_${selectedProfileId}`) || '';
      setOnlyCompleted(savedOnlyCompleted);
      setOnlyMythic(savedOnlyMythic);
      setShowHidden(savedShowHidden);
      setSortBy(savedSortBy);
      setSortOrder(savedSortOrder);
      setItemsPerPage(savedPerPage);
      setGenerationFilter(savedGenFilter);
      loadGames({ onlyCompleted: savedOnlyCompleted, onlyMythic: savedOnlyMythic, showHidden: savedShowHidden });
      loadSyncStatus();
      loadBackupRestoreStatus();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProfileId, sortBy, sortOrder, currentPage, itemsPerPage, reloadTrigger, generationFilter, searchQuery]);

  // Keep the current page/per-page in the URL so returning from a game
  // (browser back or the in-app back button) restores the same pagination.
  useEffect(() => {
    if (!selectedProfileId) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set('profileId', selectedProfileId);
    if (currentPage > 1) params.set('page', String(currentPage));
    else params.delete('page');
    if (itemsPerPage !== 100) params.set('perPage', String(itemsPerPage));
    else params.delete('perPage');

    const next = params.toString();
    if (next !== searchParams.toString()) {
      router.replace(`/xbox${next ? `?${next}` : ''}`, { scroll: false });
    }
  }, [currentPage, itemsPerPage, selectedProfileId, searchParams, router]);

  // Reload games when toggle state changes (user clicks a toggle)
  const toggleReloadRef = useRef(false);
  useEffect(() => {
    if (!toggleReloadRef.current) {
      toggleReloadRef.current = true;
      return;
    }
    if (selectedProfileId) {
      loadGames({ onlyCompleted, onlyMythic, showHidden });
    }
  }, [onlyCompleted, onlyMythic, showHidden]);

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (syncPollRef.current) {
        clearInterval(syncPollRef.current);
        syncPollRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (backupRestorePollInterval) {
        clearInterval(backupRestorePollInterval);
      }
    };
  }, [backupRestorePollInterval]);

  const handleProfileChange = (profileId: string) => {
    // Stop any existing polling
    stopSyncPolling();
    if (backupRestorePollInterval) {
      clearInterval(backupRestorePollInterval);
      setBackupRestorePollInterval(null);
    }
    setSelectedProfileId(profileId);
    setCurrentPage(1);
    router.push(`/xbox?profileId=${profileId}`, { scroll: false });
  };

  // Fetch unfiltered gamerscore totals (persists regardless of UI filters)
  const loadBaseGamerscore = async (profileId = selectedProfileId) => {
    if (!profileId) return;
    const requestId = ++baseStatsRequestRef.current;
    try {
      const [allRes, x360Res] = await Promise.all([
        apiClient.get<GameSummary>(`/games/summary?platform=xbox&profileId=${profileId}`),
        apiClient.get<GameSummary>(`/games/summary?platform=xbox&profileId=${profileId}&device=Xbox360`),
      ]);
      if (requestId !== baseStatsRequestRef.current) return;
      setBaseGamerscore(allRes.totalCurrentGamerscore);
      setXbox360Gamerscore(x360Res.totalCurrentGamerscore);
      setBaseAchievementsUnlocked(allRes.totalAchievementsUnlocked);
      setXbox360AchievementsUnlocked(x360Res.totalAchievementsUnlocked);
      setMythicAchievements(allRes.mythicAchievementsUnlocked);
    } catch {
      // ignore — not critical
    } finally {
      if (requestId === baseStatsRequestRef.current) {
        setBaseStatsProfileId(profileId);
      }
    }
  };

  const handleProfileError = (errorMessage: string) => {
    setError(errorMessage);
  };

  const handleItemsPerPageChange = async (newItemsPerPage: number) => {
    setItemsPerPage(newItemsPerPage);
    setCurrentPage(1);
    if (selectedProfileId) localStorage.setItem(`xbox_perPage_${selectedProfileId}`, String(newItemsPerPage));
    await loadGames({ page: 1, perPage: newItemsPerPage });
  };

  // Load backup/restore status to check if operations are in progress
  const loadBackupRestoreStatus = async () => {
    try {
      const response = await fetch('/api/backup/status');
      if (response.ok) {
        const data = await response.json();
        setBackupRestoreStatus(data);

        // Start polling if there's an active operation
        if ((data.backup?.current || data.restore?.current) && !backupRestorePollInterval) {
          startBackupRestorePolling();
        }

        return data;
      }
    } catch (err) {
      console.error('Failed to load backup/restore status:', err);
    }
    return null;
  };

  // Start polling for backup/restore status
  const startBackupRestorePolling = () => {
    if (backupRestorePollInterval) {
      clearInterval(backupRestorePollInterval);
    }

    const interval = setInterval(async () => {
      const status = await loadBackupRestoreStatus();

      // Stop polling when both backup and restore are idle
      if (!status?.backup?.current && !status?.restore?.current) {
        clearInterval(interval);
        setBackupRestorePollInterval(null);
      }
    }, 2000); // Poll every 2 seconds (less frequent than sync)

    setBackupRestorePollInterval(interval);
  };

  const stopSyncPolling = () => {
    if (syncPollRef.current) {
      clearInterval(syncPollRef.current);
      syncPollRef.current = null;
    }
    setSyncPollInterval(null);
  };

  // Load sync status from server
  const loadSyncStatus = async () => {
    if (!selectedProfileId) return null;

    try {
      const response = await fetchWithTimeout(`/api/sync/status?profileId=${selectedProfileId}`, {}, 8000);
      if (response.ok) {
        const data = await response.json();
        setSyncStatus(data);

        // If there's an active sync, start polling
        if (data.current && !syncPollRef.current) {
          startSyncPolling();
        }

        return data;
      }
    } catch (err) {
      console.error('Failed to load sync status:', err);
    }
    return null;
  };

  // Start polling for sync status
  const startSyncPolling = () => {
    if (syncPollRef.current) {
      clearInterval(syncPollRef.current);
      syncPollRef.current = null;
    }

    const interval = setInterval(async () => {
      if (syncRequestInFlight.current) return;
      syncRequestInFlight.current = true;
      try {
        const status = await loadSyncStatus();

        // Ignore transient fetch failures and keep polling.
        if (status && !status.current) {
          clearInterval(interval);
          if (syncPollRef.current === interval) syncPollRef.current = null;
          setSyncPollInterval(null);

          if (status.lastCompleted?.completedAt) {
            const completedAt = status.lastCompleted.completedAt;
            if (completedAt !== lastSyncNotified.current) {
              if (status.lastCompleted.status === 'success') {
                showToast('Sync completed successfully!', 'success');
              } else {
                showToast(`Sync failed: ${status.lastCompleted.error || 'Unknown error'}`, 'error');
              }
              lastSyncNotified.current = completedAt;
              setReloadTrigger((prev) => prev + 1);
            }
          }
        }
      } finally {
        syncRequestInFlight.current = false;
      }
    }, 1000);

    syncPollRef.current = interval;
    setSyncPollInterval(interval);
  };

  // Format relative time
  const formatRelativeTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
  };

  // Cancel sync
  const cancelSync = async () => {
    if (!syncStatus?.current?.operationId) return;

    try {
      await apiClient.delete(`/sync/cancel/${syncStatus.current.operationId}`);
      showToast('Sync cancelled', 'success');
      stopSyncPolling();
      await loadSyncStatus();
    } catch {
      showToast('Failed to cancel sync', 'error');
    }
  };

  // Trigger sync
  const triggerSync = async () => {
    if (!selectedProfileId) return;

    try {
      await apiClient.post(`/sync/xbox?profileId=${selectedProfileId}`, {});
      showToast('Sync started', 'success');
      startSyncPolling();
      setTimeout(async () => {
        await loadSyncStatus();
      }, 500);
    } catch {
      showToast('Failed to start sync', 'error');
    }
  };

  const loadGames = async (overrides?: { page?: number; perPage?: number; onlyCompleted?: boolean; onlyMythic?: boolean; showHidden?: boolean }) => {
    if (!selectedProfileId) return;

    setLoading(true);
    setError('');

    const page = overrides?.page ?? currentPage;
    const perPage = overrides?.perPage ?? itemsPerPage;
    const effectiveOnlyCompleted = overrides?.onlyCompleted ?? onlyCompleted;
    const effectiveOnlyMythic = overrides?.onlyMythic ?? onlyMythic;
    const effectiveShowHidden = overrides?.showHidden ?? showHidden;

    try {
      const params = new URLSearchParams({
        platform: 'xbox',
        profileId: selectedProfileId,
        limit: perPage.toString(),
        offset: ((page - 1) * perPage).toString(),
        sortBy: sortBy,
        sortOrder: sortOrder,
      });

      if (effectiveOnlyCompleted) {
        params.append('onlyCompleted', 'true');
      }
      if (effectiveOnlyMythic) {
        params.append('onlyMythic', 'true');
      }
      if (!effectiveShowHidden) {
        params.append('excludeHidden', 'true');
      }
      if (generationFilter) {
        params.append('device', generationFilter);
      }
      if (searchQuery) {
        params.append('search', searchQuery);
      }
      params.append('includeStats', 'false');

      const response = await apiClient.get<GamesResponse>(`/games?${params.toString()}`);
      setGames(response.data);
      setTotalCount(response.pagination.total);
      setTotalCurrentGamerscore(response.pagination.totalCurrentGamerscore);
      setTotalMaxGamerscore(response.pagination.totalMaxGamerscore);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load games');
    } finally {
      setLoading(false);
    }
  };

  const actionsLocked = !!syncStatus?.current || !!backupRestoreStatus?.backup?.current || !!backupRestoreStatus?.restore?.current;
  const syncBlocked = !!backupRestoreStatus?.backup?.current || !!backupRestoreStatus?.restore?.current;

  return (
    <div data-platform="xbox">
      <LibraryHeader
        platform="xbox"
        title="Xbox Achievements"
        eyebrow={currentProfile?.profileId}
        actions={
          selectedProfileId ? (
            <>
              <Link
                href={`/settings/edit?id=${encodeURIComponent(selectedProfileId)}&returnTo=${encodeURIComponent(`/xbox?profileId=${selectedProfileId}`)}`}
                onClick={(e) => {
                  if (actionsLocked) e.preventDefault();
                }}
                className="btn btn-secondary"
                aria-disabled={actionsLocked}
              >
                <PencilIcon className="h-4 w-4" />
                Edit
              </Link>
              {!syncStatus?.current && (
                <button
                  onClick={triggerSync}
                  disabled={syncBlocked}
                  className="btn btn-primary"
                  title={syncBlocked ? 'Sync disabled during backup/restore operations' : ''}
                >
                  <RefreshIcon className="h-4 w-4" />
                  Sync Now
                </button>
              )}
            </>
          ) : undefined
        }
      >
        <ProfileSelector
          platform="xbox"
          selectedProfileId={selectedProfileId}
          onSelectProfile={handleProfileChange}
          onError={handleProfileError}
          onProfilesLoaded={(count) => setNoProfiles(count === 0)}
          onSelectedProfileChange={setCurrentProfile}
          reloadTrigger={reloadTrigger}
        />
      </LibraryHeader>

        {/* Re-auth banner */}
        {tokenExpired && (
          <div className="notice notice-warning mb-4">
            <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">
              Your Xbox token has expired. Re-connect your account to resume syncing.
            </span>
            {reAuthUrl && (
              <a
                href={reAuthUrl}
                className="btn btn-secondary btn-sm shrink-0 !text-amber-200"
              >
                Re-connect Xbox
              </a>
            )}
          </div>
        )}

        {/* Sync Progress Banner */}
        {selectedProfileId && syncStatus?.current && (
          <SyncProgressBanner
            message={syncStatus.current.message}
            progress={syncStatus.current.progress}
            onCancel={cancelSync}
          />
        )}

        {/* Last Sync Info */}
        {selectedProfileId && baseStatsProfileId === selectedProfileId && !syncStatus?.current && syncStatus?.lastCompleted && (
          <StatsStrip className="mb-4">
            {mythicAchievements !== undefined && (
              <StatTile
                title="Mythic achievements earned by completing every original/base game achievement. DLC and title-update achievements are not required."
                label="Mythic"
                value={mythicAchievements.toLocaleString()}
                valueClassName="text-[var(--xbox-accent)]"
              />
            )}
            {baseGamerscore !== undefined && baseGamerscore > 0 && (
              <>
                <StatTile
                  title="Total gamerscore from all platforms."
                  label="Gamerscore"
                  value={baseGamerscore.toLocaleString()}
                  valueClassName="text-[var(--xbox-accent)]"
                />
                {xbox360Gamerscore !== undefined && xbox360Gamerscore > 0 && (
                  <StatTile
                    title="Total gamerscore from xbox 360 only."
                    label="Xbox 360 Gamerscore"
                    value={xbox360Gamerscore.toLocaleString()}
                    valueClassName="text-[var(--xbox-accent)]"
                  />
                )}
              </>
            )}
            {baseAchievementsUnlocked !== undefined && baseAchievementsUnlocked > 0 && (
              <>
                <StatTile
                  title="Total achievements unlocked across all Xbox games."
                  label="Achievements"
                  value={baseAchievementsUnlocked.toLocaleString()}
                  valueClassName="text-[var(--xbox-accent)]"
                />
                {xbox360AchievementsUnlocked !== undefined && xbox360AchievementsUnlocked > 0 && (
                  <StatTile
                    title="Achievements unlocked from Xbox 360 games only."
                    label="Xbox 360 Achievements"
                    value={xbox360AchievementsUnlocked.toLocaleString()}
                    valueClassName="text-[var(--xbox-accent)]"
                  />
                )}
              </>
            )}
            <StatTile
              label="Last Sync"
              bold={false}
              spanFull={
                [
                  baseGamerscore !== undefined && baseGamerscore > 0 ? 1 : 0,
                  xbox360Gamerscore !== undefined && xbox360Gamerscore > 0 ? 1 : 0,
                  baseAchievementsUnlocked !== undefined && baseAchievementsUnlocked > 0 ? 1 : 0,
                  xbox360AchievementsUnlocked !== undefined && xbox360AchievementsUnlocked > 0 ? 1 : 0,
                  mythicAchievements !== undefined ? 1 : 0,
                ].reduce((total, value) => total + value, 0) % 2 === 0
              }
              value={
                <>
                  {formatRelativeTime(syncStatus.lastCompleted.completedAt)}
                  {syncStatus.lastCompleted.status === 'success' ? (
                    <span className="text-green-400 ml-2">✓</span>
                  ) : (
                    <span className="text-red-400 ml-2">✗</span>
                  )}
                </>
              }
            />
          </StatsStrip>
        )}

      {/* Filters */}
      {selectedProfileId && (
        <GameToolbar
          accent="var(--xbox-accent)"
          onSearch={(q) => { setSearchQuery(q); setCurrentPage(1); }}
          viewMode={viewMode}
          onViewModeChange={handleViewModeChange}
          onlyCompleted={onlyCompleted}
          onOnlyCompletedChange={(next) => {
            setOnlyCompleted(next);
            if (next) setOnlyMythic(false);
            if (selectedProfileId) {
              localStorage.setItem(`xbox_onlyCompleted_${selectedProfileId}`, String(next));
              if (next) localStorage.setItem(`xbox_onlyMythic_${selectedProfileId}`, 'false');
            }
          }}
          secondaryFilterLabel="Mythic Only"
          secondaryFilter={onlyMythic}
          onSecondaryFilterChange={(next) => {
            setOnlyMythic(next);
            if (next) setOnlyCompleted(false);
            if (selectedProfileId) {
              localStorage.setItem(`xbox_onlyMythic_${selectedProfileId}`, String(next));
              if (next) localStorage.setItem(`xbox_onlyCompleted_${selectedProfileId}`, 'false');
            }
          }}
          secondaryFilterTitle="Games where the Mythic achievement has been earned."
          showHidden={showHidden}
          onShowHiddenChange={(next) => { setShowHidden(next); if (selectedProfileId) localStorage.setItem(`xbox_showHidden_${selectedProfileId}`, String(next)); }}
          showHiddenTitle="Show games you have manually hidden."
          generationOptions={GENERATION_FILTERS}
          generationFilter={generationFilter}
          onGenerationFilterChange={(value) => { setGenerationFilter(value); if (selectedProfileId) localStorage.setItem(`xbox_generationFilter_${selectedProfileId}`, value); }}
          sortByOptions={[
            { value: 'title', label: 'Title' },
            { value: 'completionPercent', label: 'Completion %' },
            { value: 'currentGamerscore', label: 'Gamerscore' },
            { value: 'achievementsTotal', label: 'Achievements' },
            { value: 'lastSyncedAt', label: 'Last Synced' },
          ]}
          sortBy={sortBy}
          onSortByChange={(value) => { setSortBy(value); if (selectedProfileId) localStorage.setItem(`xbox_sortBy_${selectedProfileId}`, value); }}
          sortOrder={sortOrder}
          onSortOrderChange={(value) => { setSortOrder(value); if (selectedProfileId) localStorage.setItem(`xbox_sortOrder_${selectedProfileId}`, value); }}
        />
      )}

      {error && <InlineError message={error} />}

      {!selectedProfileId && noProfiles ? (
        <NoProfileEmpty
          platform="xbox"
          description="Add an Xbox profile to start tracking your games and achievements."
          href="/setup?platform=xbox"
        />
      ) : selectedProfileId ? (
        <>
          <GameGrid
            games={games}
            loading={loading}
            viewMode={viewMode}
            emptyMessage={
              onlyMythic
                ? 'No Mythic Xbox games yet.'
                : onlyCompleted
                  ? 'No 100% completed Xbox games yet.'
                  : 'No Xbox games found. Try syncing your profile.'
            }
            onGamesUpdated={() => setReloadTrigger((r) => r + 1)}
          />
          {!loading && (
            <LibraryPagination
              currentPage={currentPage}
              itemsPerPage={itemsPerPage}
              totalCount={totalCount}
              onPageChange={setCurrentPage}
              onItemsPerPageChange={handleItemsPerPageChange}
            />
          )}
        </>
      ) : null}

      {/* Toast notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

export default function XboxPage() {
  return (
    <Suspense fallback={<div className="py-8 text-sm text-ink-muted">Loading...</div>}>
      <XboxPageContent />
    </Suspense>
  );
}
