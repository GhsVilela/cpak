'use client';

import { useEffect, useState, Suspense, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiClient } from '../../services/apiClient';
import { fetchWithTimeout } from '../../services/fetchWithTimeout';
import ProfileSelector, { type SelectedProfileSummary } from '../../components/ProfileSelector';
import GameGrid from '../../components/GameGrid';
import GameToolbar from '../../components/GameToolbar';
import { StatsStrip, StatTile } from '../../components/StatsStrip';
import type { ViewMode } from '../../components/ViewModeSelector';
import Toast from '../../components/Toast';
import TrophyIcon from '../../components/TrophyIcon';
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
  isHidden?: boolean;
}

interface TrophySummary {
  totalBronze: number;
  totalSilver: number;
  totalGold: number;
  totalPlatinum: number;
}

interface GamesResponse {
  data: Game[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
    trophySummary?: TrophySummary;
  };
}

interface GameSummary {
  trophySummary?: TrophySummary;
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

interface PSNProfile {
  _id: string;
  profileId: string;
  displayName: string;
  platform: string;
  credentials?: {
    configured?: boolean;
    /** Access-token expiry. */
    expiresAt?: string;
    /** Refresh-token expiry — the actual PSN login lifetime. */
    refreshTokenExpiresAt?: string;
    refreshTokenConfigured?: boolean;
  };
}

const GENERATION_FILTERS = [
  { value: '', label: 'All Platforms' },
  { value: 'PS5', label: 'PS5' },
  { value: 'PS4', label: 'PS4' },
  { value: 'PS3', label: 'PS3' },
  { value: 'PSVita', label: 'PS Vita' },
];

function PlayStationPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [noProfiles, setNoProfiles] = useState(false);
  const [onlyCompleted, setOnlyCompleted] = useState(false);
  const [onlyPlatinum, setOnlyPlatinum] = useState(false);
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
  const [trophySummary, setTrophySummary] = useState<TrophySummary | undefined>(undefined);
  const [baseTrophySummary, setBaseTrophySummary] = useState<TrophySummary | undefined>(undefined);
  // Profile whose base stats have finished loading, so the last-sync strip
  // never renders half-populated while base stats are still in flight.
  const [baseStatsProfileId, setBaseStatsProfileId] = useState<string | null>(null);
  const baseStatsRequestRef = useRef(0);
  const [selectedProfileId, setSelectedProfileId] = useState<string | undefined>(
    searchParams.get('profileId') || undefined
  );
  const [currentProfile, setCurrentProfile] = useState<SelectedProfileSummary | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<PSNProfile | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // View mode — persisted per-platform in localStorage
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('cpak-view-mode-playstation') as ViewMode) || 'capsule';
    }
    return 'capsule';
  });

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    localStorage.setItem('cpak-view-mode-playstation', mode);
  };

  // Sync status polling
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [syncPollInterval, setSyncPollInterval] = useState<NodeJS.Timeout | null>(null);
  const lastSyncNotified = useRef<string | null>(null);
  const syncRequestInFlight = useRef(false);
  const syncPollRef = useRef<NodeJS.Timeout | null>(null);

  // Backup/Restore status (to block edit/sync during backup/restore)
  const [backupRestoreStatus, setBackupRestoreStatus] = useState<BackupRestoreStatus | null>(null);
  const [backupRestorePollInterval, setBackupRestorePollInterval] = useState<NodeJS.Timeout | null>(null);

  // Toast state
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info') => {
    setToast({ message, type });
  };

  // Load selected profile details (to check token expiry, re-auth)
  useEffect(() => {
    if (!selectedProfileId) return;
    apiClient.get<PSNProfile[]>('/profiles?platform=playstation').then((profiles) => {
      const found = profiles.find((p) => p._id === selectedProfileId);
      setSelectedProfile(found ?? null);
    }).catch(() => {/* ignore */});
  }, [selectedProfileId]);

  // Check if the PSN login is actually expired.
  //
  // `expiresAt` is only the short-lived access-token expiry (about one hour).
  // The account is still usable as long as the long-lived refresh token is
  // valid, so only fall back to `expiresAt` when no refresh token exists.
  const psnCredentials = selectedProfile?.credentials;
  const tokenExpired =
    !!psnCredentials &&
    (
      psnCredentials.refreshTokenExpiresAt
        ? new Date(psnCredentials.refreshTokenExpiresAt) < new Date()
        : psnCredentials.refreshTokenConfigured === false && !!psnCredentials.expiresAt
          ? new Date(psnCredentials.expiresAt) < new Date()
          : false
    );

  // Clear profile-specific summary/status while switching profiles so stale
  // values cannot flash before the new profile's requests finish.
  useEffect(() => {
    setSyncStatus(null);
    setBaseTrophySummary(undefined);
    setBaseStatsProfileId(null);
    lastSyncNotified.current = null;
  }, [selectedProfileId]);

  // Base stats only depend on the profile and completed syncs, not on the
  // current page/sort/filter state.
  useEffect(() => {
    if (!selectedProfileId) return;
    void loadBaseTrophySummary(selectedProfileId);
    return () => {
      baseStatsRequestRef.current += 1;
    };
  }, [selectedProfileId, reloadTrigger]);

  useEffect(() => {
    if (selectedProfileId) {
      const savedOnlyCompleted = localStorage.getItem(`playstation_onlyCompleted_${selectedProfileId}`) === 'true';
      const savedOnlyPlatinum =
        !savedOnlyCompleted &&
        localStorage.getItem(`playstation_onlyPlatinum_${selectedProfileId}`) === 'true';
      const savedShowHidden = localStorage.getItem(`playstation_showHidden_${selectedProfileId}`) === 'true';
      const savedSortBy = localStorage.getItem(`playstation_sortBy_${selectedProfileId}`) || 'completionPercent';
      const savedSortOrder = (localStorage.getItem(`playstation_sortOrder_${selectedProfileId}`) || 'desc') as 'asc' | 'desc';
      const savedPerPage = Number(localStorage.getItem(`playstation_perPage_${selectedProfileId}`)) || 100;
      const savedGenFilter = localStorage.getItem(`playstation_generationFilter_${selectedProfileId}`) || '';
      setOnlyCompleted(savedOnlyCompleted);
      setOnlyPlatinum(savedOnlyPlatinum);
      setShowHidden(savedShowHidden);
      setSortBy(savedSortBy);
      setSortOrder(savedSortOrder);
      setItemsPerPage(savedPerPage);
      setGenerationFilter(savedGenFilter);
      loadGames({ onlyCompleted: savedOnlyCompleted, onlyPlatinum: savedOnlyPlatinum, showHidden: savedShowHidden });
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
      router.replace(`/playstation${next ? `?${next}` : ''}`, { scroll: false });
    }
  }, [currentPage, itemsPerPage, selectedProfileId, searchParams, router]);

  // Reload when toggle changes
  const toggleReloadRef = useRef(false);
  useEffect(() => {
    if (!toggleReloadRef.current) {
      toggleReloadRef.current = true;
      return;
    }
    if (selectedProfileId) {
      loadGames({ onlyCompleted, onlyPlatinum, showHidden });
    }
  }, [onlyCompleted, onlyPlatinum, showHidden]);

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
    }, 2000);

    setBackupRestorePollInterval(interval);
  };

  const handleProfileChange = (profileId: string) => {
    stopSyncPolling();
    setSelectedProfileId(profileId);
    setCurrentPage(1);
    router.push(`/playstation?profileId=${profileId}`, { scroll: false });
  };

  // Fetch unfiltered trophy totals (persists regardless of UI filters)
  const loadBaseTrophySummary = async (profileId = selectedProfileId) => {
    if (!profileId) return;
    const requestId = ++baseStatsRequestRef.current;
    try {
      const res = await apiClient.get<GameSummary>(
        `/games/summary?platform=playstation&profileId=${profileId}`
      );
      if (requestId !== baseStatsRequestRef.current) return;
      setBaseTrophySummary(res.trophySummary);
    } catch {
      // ignore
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
    if (selectedProfileId) localStorage.setItem(`playstation_perPage_${selectedProfileId}`, String(newItemsPerPage));
    await loadGames({ page: 1, perPage: newItemsPerPage });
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
        if (data.current && !syncPollRef.current) {
          startSyncPolling();
        }
        return data;
      }
    } catch {
      // ignore
    }
    return null;
  };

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

  const triggerSync = async () => {
    if (!selectedProfileId) return;
    try {
      await apiClient.post(`/sync/playstation?profileId=${selectedProfileId}`, {});
      showToast('Sync started', 'success');
      startSyncPolling();
      setTimeout(async () => { await loadSyncStatus(); }, 500);
    } catch {
      showToast('Failed to start sync', 'error');
    }
  };

  const loadGames = async (overrides?: { page?: number; perPage?: number; onlyCompleted?: boolean; onlyPlatinum?: boolean; showHidden?: boolean }) => {
    if (!selectedProfileId) return;
    setLoading(true);
    setError('');

    const page = overrides?.page ?? currentPage;
    const perPage = overrides?.perPage ?? itemsPerPage;
    const effectiveOnlyCompleted = overrides?.onlyCompleted ?? onlyCompleted;
    const effectiveOnlyPlatinum = overrides?.onlyPlatinum ?? onlyPlatinum;
    const effectiveShowHidden = overrides?.showHidden ?? showHidden;

    try {
      const params = new URLSearchParams({
        platform: 'playstation',
        profileId: selectedProfileId,
        limit: perPage.toString(),
        offset: ((page - 1) * perPage).toString(),
        sortBy,
        sortOrder,
      });
      if (effectiveOnlyCompleted) params.append('onlyCompleted', 'true');
      if (effectiveOnlyPlatinum) params.append('onlyPlatinum', 'true');
      if (!effectiveShowHidden) params.append('excludeHidden', 'true');
      if (generationFilter) params.append('device', generationFilter);
      if (searchQuery) params.append('search', searchQuery);
      params.append('includeStats', 'false');

      const response = await apiClient.get<GamesResponse>(`/games?${params.toString()}`);
      setGames(response.data);
      setTotalCount(response.pagination.total);
      setTrophySummary(response.pagination.trophySummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load games');
    } finally {
      setLoading(false);
    }
  };

  const actionsLocked = !!syncStatus?.current || !!backupRestoreStatus?.backup?.current || !!backupRestoreStatus?.restore?.current;
  const syncBlocked = !!backupRestoreStatus?.backup?.current || !!backupRestoreStatus?.restore?.current;

  return (
    <div data-platform="playstation">
      <LibraryHeader
        platform="playstation"
        title="PlayStation Trophies"
        eyebrow={currentProfile?.profileId}
        actions={
          selectedProfileId ? (
            <>
              <a
                href={actionsLocked ? undefined : `/settings/edit?id=${encodeURIComponent(selectedProfileId)}&returnTo=${encodeURIComponent(`/playstation?profileId=${selectedProfileId}`)}`}
                className="btn btn-secondary"
                aria-disabled={actionsLocked}
              >
                <PencilIcon className="h-4 w-4" />
                Edit
              </a>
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
          platform="playstation"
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
              Your PlayStation token has expired. Re-add your profile with a fresh NPSSO token to resume syncing.
            </span>
            <a href="/settings?platform=playstation" className="btn btn-secondary btn-sm shrink-0 !text-amber-200">
              Update NPSSO
            </a>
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

        {/* Trophy summary + last sync info */}
        {selectedProfileId && baseStatsProfileId === selectedProfileId && !syncStatus?.current && (
          <StatsStrip className="mb-4">
            {baseTrophySummary && (baseTrophySummary.totalBronze + baseTrophySummary.totalSilver + baseTrophySummary.totalGold + baseTrophySummary.totalPlatinum) > 0 && (
              <>
                <StatTile
                  title="Total trophies"
                  label="Trophies"
                  value={baseTrophySummary.totalBronze + baseTrophySummary.totalSilver + baseTrophySummary.totalGold + baseTrophySummary.totalPlatinum}
                  valueClassName="text-[var(--playstation-accent)]"
                />
                {baseTrophySummary.totalPlatinum > 0 && (
                  <StatTile
                    title="Platinum trophies"
                    label="Platinum"
                    icon={<TrophyIcon grade="platinum" size={14} />}
                    value={baseTrophySummary.totalPlatinum}
                    valueClassName="text-[var(--playstation-accent)]"
                  />
                )}
                {baseTrophySummary.totalGold > 0 && (
                  <StatTile
                    title="Gold trophies"
                    label="Gold"
                    icon={<TrophyIcon grade="gold" size={14} />}
                    value={baseTrophySummary.totalGold}
                    valueClassName="text-[var(--playstation-accent)]"
                  />
                )}
                {baseTrophySummary.totalSilver > 0 && (
                  <StatTile
                    title="Silver trophies"
                    label="Silver"
                    icon={<TrophyIcon grade="silver" size={14} />}
                    value={baseTrophySummary.totalSilver}
                    valueClassName="text-[var(--playstation-accent)]"
                  />
                )}
                {baseTrophySummary.totalBronze > 0 && (
                  <StatTile
                    title="Bronze trophies"
                    label="Bronze"
                    icon={<TrophyIcon grade="bronze" size={14} />}
                    value={baseTrophySummary.totalBronze}
                    valueClassName="text-[var(--playstation-accent)]"
                  />
                )}
              </>
            )}
            {syncStatus?.lastCompleted && (
              <StatTile
                label="Last Sync"
                bold={false}
                spanFull={
                  (baseTrophySummary &&
                  (baseTrophySummary.totalBronze + baseTrophySummary.totalSilver + baseTrophySummary.totalGold + baseTrophySummary.totalPlatinum) > 0
                    ? 1 + (baseTrophySummary.totalPlatinum > 0 ? 1 : 0) + (baseTrophySummary.totalGold > 0 ? 1 : 0) + (baseTrophySummary.totalSilver > 0 ? 1 : 0) + (baseTrophySummary.totalBronze > 0 ? 1 : 0)
                    : 0) % 2 === 0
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
            )}
          </StatsStrip>
        )}

      {/* Filters */}
      {selectedProfileId && (
        <GameToolbar
          accent="var(--playstation-accent)"
          onSearch={(q) => { setSearchQuery(q); setCurrentPage(1); }}
          viewMode={viewMode}
          onViewModeChange={handleViewModeChange}
          onlyCompleted={onlyCompleted}
          onOnlyCompletedChange={(next) => {
            setOnlyCompleted(next);
            if (next) setOnlyPlatinum(false);
            if (selectedProfileId) {
              localStorage.setItem(`playstation_onlyCompleted_${selectedProfileId}`, String(next));
              if (next) localStorage.setItem(`playstation_onlyPlatinum_${selectedProfileId}`, 'false');
            }
          }}
          secondaryFilterLabel="Platinum Only"
          secondaryFilter={onlyPlatinum}
          onSecondaryFilterChange={(next) => {
            setOnlyPlatinum(next);
            if (next) setOnlyCompleted(false);
            if (selectedProfileId) {
              localStorage.setItem(`playstation_onlyPlatinum_${selectedProfileId}`, String(next));
              if (next) localStorage.setItem(`playstation_onlyCompleted_${selectedProfileId}`, 'false');
            }
          }}
          secondaryFilterTitle="Games where the Platinum trophy has been earned."
          showHidden={showHidden}
          onShowHiddenChange={(next) => { setShowHidden(next); if (selectedProfileId) localStorage.setItem(`playstation_showHidden_${selectedProfileId}`, String(next)); }}
          showHiddenTitle="Show games you have manually hidden."
          generationOptions={GENERATION_FILTERS}
          generationFilter={generationFilter}
          onGenerationFilterChange={(value) => { setGenerationFilter(value); if (selectedProfileId) localStorage.setItem(`playstation_generationFilter_${selectedProfileId}`, value); }}
          sortByOptions={[
            { value: 'title', label: 'Title' },
            { value: 'completionPercent', label: 'Completion %' },
            { value: 'achievementsTotal', label: 'Total Trophies' },
            { value: 'lastSyncedAt', label: 'Last Synced' },
          ]}
          sortBy={sortBy}
          onSortByChange={(value) => { setSortBy(value); if (selectedProfileId) localStorage.setItem(`playstation_sortBy_${selectedProfileId}`, value); }}
          sortOrder={sortOrder}
          onSortOrderChange={(value) => { setSortOrder(value); if (selectedProfileId) localStorage.setItem(`playstation_sortOrder_${selectedProfileId}`, value); }}
        />
      )}

      {error && <InlineError message={error} />}

      {!selectedProfileId && noProfiles ? (
        <NoProfileEmpty
          platform="playstation"
          description="Add a PlayStation profile to start tracking your trophies."
          href="/setup?platform=playstation"
        />
      ) : selectedProfileId ? (
        <>
          <GameGrid
            games={games}
            loading={loading}
            viewMode={viewMode}
            emptyMessage={
              onlyPlatinum
                ? 'No Platinum PlayStation games yet.'
                : onlyCompleted
                  ? 'No 100% completed PlayStation games yet.'
                  : 'No PlayStation games found. Try syncing your profile.'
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

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          duration={toast.type === 'error' ? 12000 : 8000}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

export default function PlayStationPage() {
  return (
    <Suspense fallback={<div className="py-8 text-sm text-ink-muted">Loading...</div>}>
      <PlayStationPageContent />
    </Suspense>
  );
}

