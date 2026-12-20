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
import { PencilIcon, RefreshIcon } from '../../components/icons';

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
  ownershipSource?: 'owned' | 'family_shared' | 'played_history';
  achievementsFetchFailed?: boolean;
  hasAchievementGroups?: boolean;
  baseGameAchievementsTotal?: number;
  baseGameAchievementsUnlocked?: number;
  isHidden?: boolean;
}

interface GamesResponse {
  data: Game[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
    totalAchievementsUnlocked?: number;
    /** Achievement sets (base game or DLC/update) fully completed. */
    completedGroupsTotal?: number;
    /** Games where every tracked achievement is unlocked. */
    completedGamesTotal?: number;
    /** Average completion percentage across tracked games. */
    averageCompletionPercent?: number;
    /** Unlocked achievements owned by fewer than 10% of Steam players. */
    rareAchievementsTotal?: number;
    /** Legacy alias for completedGroupsTotal. */
    completedTotal?: number;
  };
}

interface GameSummary {
  totalAchievementsUnlocked?: number;
  completedGroupsTotal?: number;
  completedGamesTotal?: number;
  averageCompletionPercent?: number;
  rareAchievementsTotal?: number;
  completedTotal?: number;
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

function SteamPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [noProfiles, setNoProfiles] = useState(false);
  const [onlyCompleted, setOnlyCompleted] = useState(false);
  const [onlyBaseCompleted, setOnlyBaseCompleted] = useState(false);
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
  const [selectedProfileId, setSelectedProfileId] = useState<string | undefined>(
    searchParams.get('profileId') || undefined
  );
  const [currentProfile, setCurrentProfile] = useState<SelectedProfileSummary | null>(null);
  
  const [searchQuery, setSearchQuery] = useState('');

  // Persistent tracked achievement count — unfiltered, only refreshed on profile/sync change
  const [baseTrackedAchievements, setBaseTrackedAchievements] = useState<number | undefined>(undefined);

  // Completed achievement groups (base game + DLC/update sets) — unfiltered base
  const [baseCompletedGroups, setBaseCompletedGroups] = useState<number | undefined>(undefined);
  // Games where every achievement is unlocked — unfiltered base
  const [baseCompletedGames, setBaseCompletedGames] = useState<number | undefined>(undefined);
  // Average completion percentage across the library — unfiltered base
  const [baseAverageCompletion, setBaseAverageCompletion] = useState<number | undefined>(undefined);
  // Unlocked rare achievements (< 10% global unlock rate) — unfiltered base
  const [baseRareAchievements, setBaseRareAchievements] = useState<number | undefined>(undefined);
  // Profile whose base stats have finished loading, so the last-sync strip
  // never renders half-populated while base stats are still in flight.
  const [baseStatsProfileId, setBaseStatsProfileId] = useState<string | null>(null);
  const baseStatsRequestRef = useRef(0);

  // View mode — persisted per-platform in localStorage
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('cpak-view-mode-steam') as ViewMode) || 'capsule';
    }
    return 'capsule';
  });

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    localStorage.setItem('cpak-view-mode-steam', mode);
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

  // Clear profile-specific summary/status while switching profiles so stale
  // values cannot flash before the new profile's requests finish.
  useEffect(() => {
    setSyncStatus(null);
    setBaseTrackedAchievements(undefined);
    setBaseCompletedGroups(undefined);
    setBaseCompletedGames(undefined);
    setBaseAverageCompletion(undefined);
    setBaseRareAchievements(undefined);
    setBaseStatsProfileId(null);
    lastSyncNotified.current = null;
  }, [selectedProfileId]);

  // Base stats only depend on the profile and completed syncs, not on the
  // current page/sort/filter state.
  useEffect(() => {
    if (!selectedProfileId) return;
    void loadBaseTrackedAchievements(selectedProfileId);
    return () => {
      baseStatsRequestRef.current += 1;
    };
  }, [selectedProfileId, reloadTrigger]);

  useEffect(() => {
    if (selectedProfileId) {
      // Load per-profile toggle state synchronously before loading games
      const savedOnlyCompleted = localStorage.getItem(`steam_onlyCompleted_${selectedProfileId}`) === 'true';
      const savedOnlyBaseCompleted =
        !savedOnlyCompleted &&
        localStorage.getItem(`steam_onlyBaseCompleted_${selectedProfileId}`) === 'true';
      const savedShowHidden = localStorage.getItem(`steam_showHidden_${selectedProfileId}`) === 'true';
      const savedSortBy = localStorage.getItem(`steam_sortBy_${selectedProfileId}`) || 'completionPercent';
      const savedSortOrder = (localStorage.getItem(`steam_sortOrder_${selectedProfileId}`) || 'desc') as 'asc' | 'desc';
      const savedPerPage = Number(localStorage.getItem(`steam_perPage_${selectedProfileId}`)) || 100;
      setOnlyCompleted(savedOnlyCompleted);
      setOnlyBaseCompleted(savedOnlyBaseCompleted);
      setShowHidden(savedShowHidden);
      setSortBy(savedSortBy);
      setSortOrder(savedSortOrder);
      setItemsPerPage(savedPerPage);
      loadGames({ onlyCompleted: savedOnlyCompleted, onlyBaseCompleted: savedOnlyBaseCompleted, showHidden: savedShowHidden });
      loadSyncStatus();
      loadBackupRestoreStatus();
    }
  }, [selectedProfileId, sortBy, sortOrder, currentPage, itemsPerPage, reloadTrigger, searchQuery]);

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
      router.replace(`/steam${next ? `?${next}` : ''}`, { scroll: false });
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
      loadGames({ onlyCompleted, onlyBaseCompleted, showHidden });
    }
  }, [onlyCompleted, onlyBaseCompleted, showHidden]);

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
    router.push(`/steam?profileId=${profileId}`, { scroll: false });
  };

  // Fetch unfiltered total achievements unlocked for this profile (persists regardless of UI filters)
  const loadBaseTrackedAchievements = async (profileId = selectedProfileId) => {
    if (!profileId) return;
    const requestId = ++baseStatsRequestRef.current;
    try {
      const params = new URLSearchParams({
        platform: 'steam',
        profileId,
      });
      const response = await apiClient.get<GameSummary>(`/games/summary?${params.toString()}`);
      if (requestId !== baseStatsRequestRef.current) return;
      const {
        totalAchievementsUnlocked,
        completedGroupsTotal,
        completedGamesTotal,
        averageCompletionPercent,
        rareAchievementsTotal,
        completedTotal,
      } = response;
      setBaseTrackedAchievements(totalAchievementsUnlocked);
      const groups = completedGroupsTotal ?? completedTotal;
      if (groups !== undefined) setBaseCompletedGroups(groups);
      if (completedGamesTotal !== undefined) setBaseCompletedGames(completedGamesTotal);
      if (averageCompletionPercent !== undefined) setBaseAverageCompletion(averageCompletionPercent);
      if (rareAchievementsTotal !== undefined) setBaseRareAchievements(rareAchievementsTotal);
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
    if (selectedProfileId) localStorage.setItem(`steam_perPage_${selectedProfileId}`, String(newItemsPerPage));
    // Load immediately with new values
    await loadGames({ page: 1, perPage: newItemsPerPage });
  };

  const loadGames = async (overrides?: { page?: number; perPage?: number; onlyCompleted?: boolean; onlyBaseCompleted?: boolean; showHidden?: boolean }) => {
    if (!selectedProfileId) return;

    setLoading(true);
    setError('');

    const page = overrides?.page ?? currentPage;
    const perPage = overrides?.perPage ?? itemsPerPage;
    const effectiveOnlyCompleted = overrides?.onlyCompleted ?? onlyCompleted;
    const effectiveOnlyBaseCompleted = overrides?.onlyBaseCompleted ?? onlyBaseCompleted;
    const effectiveShowHidden = overrides?.showHidden ?? showHidden;

    try {
      const params = new URLSearchParams({
        platform: 'steam',
        profileId: selectedProfileId,
        limit: perPage.toString(),
        offset: ((page - 1) * perPage).toString(),
        sortBy: sortBy,
        sortOrder: sortOrder,
      });
      
      if (effectiveOnlyCompleted) {
        params.append('onlyCompleted', 'true');
      }
      if (effectiveOnlyBaseCompleted) {
        params.append('onlyBaseCompleted', 'true');
      }
      if (!effectiveShowHidden) {
        params.append('excludeHidden', 'true');
      }
      if (searchQuery) {
        params.append('search', searchQuery);
      }
      params.append('includeStats', 'false');

      const response = await apiClient.get<GamesResponse>(`/games?${params.toString()}`);
      setGames(response.data);
      setTotalCount(response.pagination.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load games');
    } finally {
      setLoading(false);
    }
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
    // Clear existing interval if any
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
      // Never overlap requests when the backend is briefly busy.
      if (syncRequestInFlight.current) return;
      syncRequestInFlight.current = true;
      try {
        const status = await loadSyncStatus();

        // A null status means the request failed/was aborted; keep polling
        // instead of treating a transient failure as a finished sync.
        if (status && !status.current) {
          clearInterval(interval);
          if (syncPollRef.current === interval) syncPollRef.current = null;
          setSyncPollInterval(null);

          // Only show toast if this is a new completed sync
          if (status.lastCompleted?.completedAt) {
            const completedAt = status.lastCompleted.completedAt;
            if (completedAt !== lastSyncNotified.current) {
              if (status.lastCompleted.status === 'success') {
                showToast('Sync completed successfully!', 'success');
              } else {
                showToast(`Sync failed: ${status.lastCompleted.error || 'Unknown error'}`, 'error');
              }
              lastSyncNotified.current = completedAt;
              // Reload games after sync completes
              setReloadTrigger((prev) => prev + 1);
            }
          }
        }
      } finally {
        syncRequestInFlight.current = false;
      }
    }, 1000); // Poll every 1 second
    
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
    return date.toLocaleDateString();
  };

  // Cancel sync
  const cancelSync = async () => {
    if (!syncStatus?.current?.operationId) return;
    
    try {
      await apiClient.delete(`/sync/cancel/${syncStatus.current.operationId}`);
      showToast('Sync cancelled', 'success');
      stopSyncPolling();
      // Reload status
      await loadSyncStatus();
    } catch (err) {
      showToast('Failed to cancel sync', 'error');
    }
  };

  // Trigger sync
  const triggerSync = async () => {
    if (!selectedProfileId) return;
    
    try {
      await apiClient.post(`/sync/steam?profileId=${selectedProfileId}`, {});
      showToast('Sync started', 'success');
      
      // Start polling immediately (don't wait for status check)
      startSyncPolling();
      
      // Load initial status (with small delay to allow backend to create the operation)
      setTimeout(async () => {
        await loadSyncStatus();
      }, 500);
    } catch (err) {
      showToast('Failed to start sync', 'error');
    }
  };

  const actionsLocked = !!syncStatus?.current || !!backupRestoreStatus?.backup?.current || !!backupRestoreStatus?.restore?.current;
  const syncBlocked = !!backupRestoreStatus?.backup?.current || !!backupRestoreStatus?.restore?.current;

  return (
    <div data-platform="steam">
      <LibraryHeader
        platform="steam"
        title="Steam Library"
        eyebrow={currentProfile?.profileId}
        actions={
          selectedProfileId ? (
            <>
              <Link
                href={`/settings/edit?id=${encodeURIComponent(selectedProfileId)}&returnTo=${encodeURIComponent(`/steam?profileId=${selectedProfileId}`)}`}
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
          platform="steam"
          selectedProfileId={selectedProfileId}
          onSelectProfile={handleProfileChange}
          onError={handleProfileError}
          onProfilesLoaded={(count) => setNoProfiles(count === 0)}
          onSelectedProfileChange={setCurrentProfile}
          reloadTrigger={reloadTrigger}
        />
      </LibraryHeader>

        {/* Sync Status Banner */}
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
            {baseTrackedAchievements !== undefined && (
              <StatTile
                title="Total achievements unlocked and tracked by cpak."
                label="Achievements Unlocked"
                value={baseTrackedAchievements.toLocaleString()}
                valueClassName="text-[var(--steam-accent)]"
              />
            )}
            {baseRareAchievements !== undefined && (
              <StatTile
                title="Unlocked achievements owned by fewer than 10% of Steam players — Steam's rare achievement threshold."
                label="Rare Achievements"
                value={
                  <span className="text-[var(--steam-accent)]">{baseRareAchievements.toLocaleString()}</span>
                }
              />
            )}
            {baseCompletedGames !== undefined && (
              <StatTile
                title="Games where every tracked achievement — base game and DLC/updates — is unlocked."
                label="Completed Games"
                value={
                  <span className="text-[var(--steam-accent)]">{baseCompletedGames.toLocaleString()}</span>
                }
              />
            )}
            {baseCompletedGroups !== undefined && (
              <StatTile
                title="Achievement sets fully completed across your library. A base game set and each DLC/update set count separately."
                label="Completed Sets"
                value={
                  <span className="text-[var(--steam-accent)]">{baseCompletedGroups.toLocaleString()}</span>
                }
              />
            )}
            {baseAverageCompletion !== undefined && (
              <StatTile
                title={`Steam's average game completion rate across eligible games, rounded down for display. Exact average: ${baseAverageCompletion.toFixed(2)}%`}
                label="Avg Completion"
                value={
                  <span className="text-[var(--steam-accent)]">{Math.floor(baseAverageCompletion)}%</span>
                }
              />
            )}
            <StatTile
              label="Last Sync"
              bold={false}
              spanFull={
                [
                  baseTrackedAchievements,
                  baseCompletedGames,
                  baseCompletedGroups,
                  baseAverageCompletion,
                  baseRareAchievements,
                ].filter((value) => value !== undefined).length % 2 === 0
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

      {selectedProfileId && (
        <GameToolbar
          accent="var(--steam-accent)"
          onSearch={(q) => { setSearchQuery(q); setCurrentPage(1); }}
          viewMode={viewMode}
          onViewModeChange={handleViewModeChange}
          onlyCompleted={onlyCompleted}
          onOnlyCompletedChange={(next) => {
            setOnlyCompleted(next);
            if (next) setOnlyBaseCompleted(false);
            if (selectedProfileId) {
              localStorage.setItem(`steam_onlyCompleted_${selectedProfileId}`, String(next));
              if (next) localStorage.setItem(`steam_onlyBaseCompleted_${selectedProfileId}`, 'false');
            }
          }}
          secondaryFilterLabel="Completed Only"
          secondaryFilter={onlyBaseCompleted}
          onSecondaryFilterChange={(next) => {
            setOnlyBaseCompleted(next);
            if (next) setOnlyCompleted(false);
            if (selectedProfileId) {
              localStorage.setItem(`steam_onlyBaseCompleted_${selectedProfileId}`, String(next));
              if (next) localStorage.setItem(`steam_onlyCompleted_${selectedProfileId}`, 'false');
            }
          }}
          secondaryFilterTitle="Games whose base-game achievements are complete. DLC and update sets are not required."
          showHidden={showHidden}
          onShowHiddenChange={(next) => { setShowHidden(next); if (selectedProfileId) localStorage.setItem(`steam_showHidden_${selectedProfileId}`, String(next)); }}
          showHiddenTitle="Show games with revoked licenses and games you have manually hidden."
          generationFilter=""
          onGenerationFilterChange={() => {}}
          sortByOptions={[
            { value: 'title', label: 'Title' },
            { value: 'completionPercent', label: 'Completion %' },
            { value: 'achievementsTotal', label: 'Total Achievements' },
            { value: 'lastSyncedAt', label: 'Last Synced' },
          ]}
          sortBy={sortBy}
          onSortByChange={(value) => { setSortBy(value); if (selectedProfileId) localStorage.setItem(`steam_sortBy_${selectedProfileId}`, value); }}
          sortOrder={sortOrder}
          onSortOrderChange={(value) => { setSortOrder(value); if (selectedProfileId) localStorage.setItem(`steam_sortOrder_${selectedProfileId}`, value); }}
        />
      )}

      {error && <InlineError message={error} />}

      {!selectedProfileId && noProfiles && (
        <NoProfileEmpty
          platform="steam"
          description="Add a Steam profile to start tracking your games and achievements."
          href="/setup?platform=steam"
        />
      )}

      {selectedProfileId && (
        <>
          <GameGrid
            games={games}
            loading={loading}
            viewMode={viewMode}
            emptyMessage={
              onlyBaseCompleted
                ? 'No completed Steam games yet.'
                : onlyCompleted
                  ? 'No 100% completed Steam games yet.'
                  : 'No Steam games found. Try syncing your profile.'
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
              countLabel={onlyCompleted || onlyBaseCompleted ? 'completed games' : 'total games'}
            />
          )}
        </>
      )}

      {/* Toast notifications */}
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

export default function SteamPage() {
  return (
    <Suspense fallback={<div className="py-8 text-sm text-ink-muted">Loading...</div>}>
      <SteamPageContent />
    </Suspense>
  );
}
