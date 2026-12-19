'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '../../services/apiClient';
import { fetchWithTimeout } from '../../services/fetchWithTimeout';
import ProfileSyncControls from '../../components/ProfileSyncControls';
import SchedulerSettings from '../../components/SchedulerSettings';
import DesktopSettings from '../../components/DesktopSettings';
import Toast from '../../components/Toast';
import BackupProgressModal from '../../components/BackupProgressModal';
import RestoreProgressModal from '../../components/RestoreProgressModal';
import { ProgressPayload } from '../../components/ProgressIndicator';
import { PlusIcon, UploadIcon } from '../../components/icons';

interface Profile {
  _id: string;
  platform: 'steam' | 'xbox' | 'playstation';
  profileId: string;
  displayName: string;
  createdAt: string;
  updatedAt: string;
  credentials?: {
    expiresAt?: string;
    tokenType?: string;
    hasApiKey?: boolean;
  };
}

interface SyncRun {
  _id: string;
  profileId: string | { _id: string }; // Can be string or populated object
  completedAt: string;
  status: 'success' | 'failed';
}

interface SettingsState {
  // SteamGridDB API key (for image downloads)
  steamgrid_api_key?: string;
  // IGDB credentials (for image downloads)
  igdb_client_id?: string;
  igdb_client_secret?: string;
  // Scheduler
  scheduler_enabled?: string;
  scheduler_cron?: string;
  // Xbox OAuth
  xbox_client_id?: string;
  xbox_client_secret?: string;
  xbox_redirect_uri?: string;
}

interface ConfiguredState {
  steamgrid_api_key?: boolean;
  igdb_client_secret?: boolean;
  xbox_client_secret?: boolean;
  xbox_redirect_uri?: boolean;
}

const platformColors = {
  steam: 'var(--steam-accent)',
  xbox: '#107c10',
  playstation: '#003791',
};

const platformNames = {
  steam: 'Steam',
  xbox: 'Xbox',
  playstation: 'PlayStation',
};

export default function SettingsPage() {
  const router = useRouter();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [syncRuns, setSyncRuns] = useState<Record<string, SyncRun>>({});
  const [settings, setSettings] = useState<SettingsState>({});
  const [configured, setConfigured] = useState<ConfiguredState>({});
  const [loading, setLoading] = useState(true);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [showSteamGridApiKey, setShowSteamGridApiKey] = useState(false);
  const [showXboxClientSecret, setShowXboxClientSecret] = useState(false);
  const [showIgdbClientSecret, setShowIgdbClientSecret] = useState(false);
  
  // Toast state
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'info';
    visible: boolean;
  }>({ message: '', type: 'info', visible: false });

  const showToast = (message: string, type: 'success' | 'error' | 'info') => {
    setToast({ message, type, visible: true });
  };

  const hideToast = () => {
    setToast({ ...toast, visible: false });
  };
  
  // Backup/Restore status
  interface BackupStatus {
    current: { jobId: string; status: string; progress: number; message: string } | null;
    lastCompleted: { completedAt: string; downloadedAt?: string; jobId: string } | null;
    ready: boolean;
  }
  interface RestoreStatus {
    current: { jobId: string; status: string; progress: number; message: string } | null;
    lastCompleted: { completedAt: string; metadata?: any } | null;
  }
  const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null);
  const [restoreStatus, setRestoreStatus] = useState<RestoreStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  
  // Polling interval refs
  const [backupPollInterval, setBackupPollInterval] = useState<NodeJS.Timeout | null>(null);
  const [restorePollInterval, setRestorePollInterval] = useState<NodeJS.Timeout | null>(null);
  
  // Sync status tracking (check if any sync is in progress)
  const [anySyncInProgress, setAnySyncInProgress] = useState(false);
  const [syncPollInterval, setSyncPollInterval] = useState<NodeJS.Timeout | null>(null);
  const syncRequestInFlight = useRef(false);
  const syncPollRef = useRef<NodeJS.Timeout | null>(null);
  const [profileSyncStatus, setProfileSyncStatus] = useState<Record<string, boolean>>({});
  
  // Track last notified job IDs to prevent duplicate toasts (using refs for immediate updates)
  const lastBackupNotified = useRef<string | null>(null);
  const lastRestoreCompletedNotified = useRef<string | null>(null);
  const lastRestoreFailedNotified = useRef<string | null>(null);
  const currentRestoreJobId = useRef<string | null>(null);
  const restoreInitiatedAt = useRef<Date | null>(null);

  // T065-T066: Progress modal state
  const [showBackupProgress, setShowBackupProgress] = useState(false);
  const [showRestoreProgress, setShowRestoreProgress] = useState(false);
  const [backupProgress, setBackupProgress] = useState<ProgressPayload | undefined>();
  const [restoreProgress, setRestoreProgress] = useState<ProgressPayload | undefined>();

  useEffect(() => {
    loadProfiles();
    loadSyncRuns();
    loadSettings();
    loadStatus().then((statusData) => {
      // If there's an active backup, start polling
      if (statusData?.backup?.current && !backupPollInterval) {
        startBackupPolling();
      }
      
      // If there's an active restore, start polling
      if (statusData?.restore?.current && !restorePollInterval) {
        startRestorePolling();
      }
    });

    // Cleanup polling on unmount
    return () => {
      if (backupPollInterval) {
        clearInterval(backupPollInterval);
      }
      if (restorePollInterval) {
        clearInterval(restorePollInterval);
      }
      if (syncPollRef.current) {
        clearInterval(syncPollRef.current);
        syncPollRef.current = null;
      }
    };
  }, []);
  
  // Check sync status after profiles are loaded
  useEffect(() => {
    if (profiles.length > 0) {
      checkAnySyncInProgress();
    }
  }, [profiles.length]);

  const loadProfiles = async () => {
    setLoading(true);

    try {
      const data = await apiClient.get<Profile[]>('/profiles');
      setProfiles(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load profiles', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadSyncRuns = async () => {
    try {
      const runs = await apiClient.get<SyncRun[]>('/sync/runs?limit=100');
      const runsByProfile: Record<string, SyncRun> = {};
      runs.forEach((run) => {
        const profileId = typeof run.profileId === 'string' ? run.profileId : (run.profileId as any)._id;
        if (!runsByProfile[profileId]) {
          runsByProfile[profileId] = run;
        }
      });
      setSyncRuns(runsByProfile);
    } catch (err) {
      console.error('Failed to load sync runs:', err);
    }
  };

  const loadSettings = async () => {
    try {
      const { settings: allSettings } = await apiClient.getAllSettings();
      
      const settingsObj: SettingsState = {};
      const configuredObj: ConfiguredState = {};
      
      allSettings.forEach((setting) => {
        configuredObj[setting.key as keyof ConfiguredState] = true;
        if (setting.isSecret) {
          // For secrets, don't populate value, just mark as configured
          settingsObj[setting.key as keyof SettingsState] = '';
        } else {
          settingsObj[setting.key as keyof SettingsState] = setting.value;
        }
      });
      
      setSettings(settingsObj);
      setConfigured(configuredObj);
    } catch (err) {
      console.error('Failed to load settings:', err);
    }
  };

  const handleSettingChange = (key: keyof SettingsState, value: string) => {
    setSettings((prevSettings) => ({ ...prevSettings, [key]: value }));
  };

  const handleImageProvidersSettingsSave = async () => {
    try {
      const updates: Promise<{ message: string }>[] = [];

      if (settings.steamgrid_api_key && settings.steamgrid_api_key.trim() !== '') {
        updates.push(apiClient.updateSetting('steamgrid_api_key', settings.steamgrid_api_key, 'image_provider'));
      }
      if (settings.igdb_client_id && settings.igdb_client_id.trim() !== '') {
        updates.push(apiClient.updateSetting('igdb_client_id', settings.igdb_client_id, 'image_provider'));
      }
      if (settings.igdb_client_secret && settings.igdb_client_secret.trim() !== '') {
        updates.push(apiClient.updateSetting('igdb_client_secret', settings.igdb_client_secret, 'image_provider'));
      }

      if (updates.length === 0) {
        showToast('Please enter at least one image provider setting', 'error');
        return;
      }

      await Promise.all(updates);
      showToast('Image provider settings saved successfully!', 'success');
      await loadSettings();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save image provider settings', 'error');
    }
  };

  const handleXboxSettingsSave = async () => {
    try {
      const updates: Promise<unknown>[] = [];

      if (settings.xbox_client_id && settings.xbox_client_id.trim() !== '') {
        updates.push(apiClient.updateSetting('xbox_client_id', settings.xbox_client_id, 'auth'));
      }
      if (settings.xbox_client_secret && settings.xbox_client_secret.trim() !== '') {
        updates.push(apiClient.updateSetting('xbox_client_secret', settings.xbox_client_secret, 'auth'));
      }
      if (settings.xbox_redirect_uri && settings.xbox_redirect_uri.trim() !== '') {
        updates.push(apiClient.updateSetting('xbox_redirect_uri', settings.xbox_redirect_uri, 'auth'));
      } else if (configured.xbox_redirect_uri) {
        updates.push(apiClient.deleteSetting('xbox_redirect_uri'));
      }

      if (updates.length === 0) {
        showToast('No Xbox settings to save', 'error');
        return;
      }

      await Promise.all(updates);
      showToast('Xbox settings saved successfully!', 'success');
      await loadSettings();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save Xbox settings', 'error');
    }
  };

  const handleRemoveXboxSetting = async (key: 'xbox_client_secret' | 'xbox_redirect_uri') => {
    try {
      await apiClient.deleteSetting(key);
      if (key === 'xbox_client_secret') {
        setShowXboxClientSecret(false);
      }
      setSettings((prev) => ({ ...prev, [key]: '' }));
      setConfigured((prev) => ({ ...prev, [key]: false }));
      showToast(
        key === 'xbox_client_secret'
          ? 'Xbox client secret removed'
          : 'Xbox redirect URI removed',
        'success',
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to remove Xbox setting',
        'error',
      );
    }
  };

  const handleSchedulerSettingsSave = async () => {
    try {
      if (settings.scheduler_enabled !== undefined) {
        await apiClient.updateSetting('scheduler_enabled', settings.scheduler_enabled, 'scheduler');
      }
      if (settings.scheduler_cron && settings.scheduler_cron.trim() !== '') {
        await apiClient.updateSetting('scheduler_cron', settings.scheduler_cron, 'scheduler');
      }

      showToast('Scheduler settings saved successfully!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save scheduler settings', 'error');
    }
  };

  const handleDelete = async (profileId: string) => {
    try {
      await apiClient.delete(`/profiles/${profileId}`);
      setProfiles(profiles.filter((p) => p._id !== profileId));
      setDeleteConfirm(null);
      showToast('Profile deleted successfully', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete profile', 'error');
    }
  };

  const handleAddProfile = () => {
    router.push('/setup');
  };

  // Load backup/restore status from server
  // Check if any profile has an active sync
  const checkAnySyncInProgress = async () => {
    try {
      let hasActiveSync = false;
      const profileSyncMap: Record<string, boolean> = {};
      
      // Check sync status for each profile
      for (const profile of profiles) {
        const response = await fetchWithTimeout(`/api/sync/status?profileId=${profile._id}`, {}, 8000);
        if (response.ok) {
          const data = await response.json();
          const isProfileSyncing = !!data.current;
          profileSyncMap[profile._id] = isProfileSyncing;
          
          if (isProfileSyncing) {
            hasActiveSync = true;
          }
        } else {
          profileSyncMap[profile._id] = false;
        }
      }
      
      setProfileSyncStatus(profileSyncMap);
      setAnySyncInProgress(hasActiveSync);
      
      // Start polling if sync found, stop if not. Use the ref so stale
      // render closures cannot spawn duplicate intervals.
      if (hasActiveSync) {
        if (!syncPollRef.current) {
          startSyncPolling();
        }
      } else if (syncPollRef.current) {
        clearInterval(syncPollRef.current);
        syncPollRef.current = null;
        setSyncPollInterval(null);
      }
    } catch (err) {
      console.error('Failed to check sync status:', err);
    }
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
        await checkAnySyncInProgress();
      } finally {
        syncRequestInFlight.current = false;
      }
    }, 2000); // Poll every 2 seconds
    
    syncPollRef.current = interval;
    setSyncPollInterval(interval);
  };

  const loadStatus = async () => {
    setStatusLoading(true);
    try {
      const response = await fetch('/api/backup/status');
      if (response.ok) {
        const data = await response.json();
        setBackupStatus(data.backup);
        setRestoreStatus(data.restore);
        return data; // Return status data for use in useEffect
      }
    } catch (err) {
      console.error('Failed to load backup/restore status:', err);
    } finally {
      setStatusLoading(false);
    }
    return null;
  };

  // Start polling for backup status
  const startBackupPolling = () => {
    // Clear existing interval if any
    if (backupPollInterval) {
      clearInterval(backupPollInterval);
    }

    // Use faster polling (1 second) for better progress visibility
    const interval = setInterval(async () => {
      const status = await loadStatus();
      
      // Stop polling when backup completes or fails
      if (!status?.backup?.current) {
        clearInterval(interval);
        setBackupPollInterval(null);
        
        // Only show toast if this is a new completed job
        if (status?.backup?.ready && status?.backup?.lastCompleted?.jobId) {
          const jobId = status.backup.lastCompleted.jobId;
          if (jobId !== lastBackupNotified.current) {
            showToast('Backup completed successfully!', 'success');
            lastBackupNotified.current = jobId;
          }
        }
      }
    }, 1000); // Poll every 1 second for better progress tracking
    
    setBackupPollInterval(interval);
  };

  // Start polling for restore status
  const startRestorePolling = () => {
    // Clear existing interval if any
    if (restorePollInterval) {
      clearInterval(restorePollInterval);
    }

    // Use faster polling (1 second) for better progress visibility
    const interval = setInterval(async () => {
      const status = await loadStatus();
      
      // Stop polling when restore completes or fails
      if (!status?.restore?.current) {
        // Check if restore completed successfully
        // Only show success if this completion happened AFTER we initiated the restore
        if (status?.restore?.lastCompleted?.completedAt && restoreInitiatedAt.current) {
          const completedAt = status.restore.lastCompleted.completedAt;
          const completedDate = new Date(completedAt);
          
          // Only show success if completed after we initiated AND we haven't notified about this completion
          if (completedDate >= restoreInitiatedAt.current && completedAt !== lastRestoreCompletedNotified.current) {
            showToast('Restore completed successfully!', 'success');
            lastRestoreCompletedNotified.current = completedAt;
            currentRestoreJobId.current = null;
            restoreInitiatedAt.current = null;
            loadProfiles(); // Reload profiles after restore
            clearInterval(interval);
            setRestorePollInterval(null);
            return;
          }
        }
        
        // Check if restore failed
        // Only show failure if this is our job OR the failure happened after we initiated
        if (status?.restore?.lastFailed && restoreInitiatedAt.current) {
          const failedJobId = status.restore.lastFailed.jobId;
          const failedDate = new Date(status.restore.lastFailed.createdAt);
          
          // Show error if this is our job OR the failure happened after we initiated
          const isOurJob = failedJobId === currentRestoreJobId.current;
          const failedAfterInit = failedDate >= restoreInitiatedAt.current;
          
          if ((isOurJob || failedAfterInit) && failedJobId !== lastRestoreFailedNotified.current) {
            showToast(`Restore failed: ${status.restore.lastFailed.error || 'Invalid backup file'}`, 'error');
            lastRestoreFailedNotified.current = failedJobId;
            currentRestoreJobId.current = null;
            restoreInitiatedAt.current = null;
            clearInterval(interval);
            setRestorePollInterval(null);
            return;
          }
        }
        
        // If we've shown neither success nor failure but polling stopped, clear the refs
        if (currentRestoreJobId.current || restoreInitiatedAt.current) {
          currentRestoreJobId.current = null;
          restoreInitiatedAt.current = null;
        }
        
        clearInterval(interval);
        setRestorePollInterval(null);
      }
    }, 1000); // Poll every 1 second for better progress tracking
    
    setRestorePollInterval(interval);
  };

  // T065: Start new backup (async, no modal)
  const handleCreateBackup = async () => {
    try {
      const response = await fetch('/api/backup/start', {
        method: 'POST'
      });
      
      if (!response.ok) throw new Error('Failed to start backup');
      
      const { jobId } = await response.json();
      showToast('Backup started successfully', 'success');
      
      // Poll status to update the card
      await loadStatus();
      
      // Start polling using shared function
      startBackupPolling();
      
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to start backup', 'error');
    }
  };

  // Download ready backup with progress tracking
  const handleDownloadBackup = async () => {
    if (!backupStatus?.lastCompleted?.jobId) return;
    
    try {
      const jobId = backupStatus.lastCompleted.jobId;
      
      // Show progress modal
      setShowBackupProgress(true);
      setBackupProgress({
        status: 'downloading',
        progress: {
          current: 0,
          total: 100,
          percentage: 0
        },
        currentStep: 'Downloading backup file...',
        details: {}
      });
      
      // Use XMLHttpRequest for real download progress tracking (same as restore upload)
      const blob = await new Promise<Blob>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.responseType = 'blob';
        
        // Track download progress
        xhr.addEventListener('progress', (e) => {
          if (e.lengthComputable) {
            const percentage = Math.round((e.loaded / e.total) * 100);
            setBackupProgress({
              status: 'downloading',
              progress: {
                current: e.loaded,
                total: e.total,
                percentage: percentage
              },
              currentStep: 'Downloading backup file...',
              details: {
                fileSize: e.total
              }
            });
          }
        });
        
        xhr.addEventListener('load', () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(xhr.response as Blob);
          } else {
            reject(new Error('Failed to download backup'));
          }
        });
        
        xhr.addEventListener('error', () => {
          reject(new Error('Download failed'));
        });
        
        xhr.open('GET', `/api/backup/download/${jobId}`);
        xhr.send();
      });
      
      // Trigger download
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cpak-backup-${Date.now()}.zip`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      
      // Download complete - update modal
      setBackupProgress({
        status: 'downloading',
        progress: {
          current: blob.size,
          total: blob.size,
          percentage: 100
        },
        currentStep: 'Download complete!',
        details: {
          fileSize: blob.size
        }
      });
      
      // Close modal after brief delay, then show toast
      setTimeout(() => {
        setShowBackupProgress(false);
        showToast('Backup downloaded successfully', 'success');
      }, 1000);
      
      // Refresh status to show download timestamp
      await loadStatus();
    } catch (err) {
      setShowBackupProgress(false);
      showToast(err instanceof Error ? err.message : 'Failed to download backup', 'error');
    }
  };

  // T066: Start restore - show modal only for upload progress
  const handleRestoreBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Show progress modal only for upload
    setShowRestoreProgress(true);
    setRestoreProgress({
      status: 'uploading',
      progress: {
        current: 0,
        total: file.size,
        percentage: 0
      },
      currentStep: 'Uploading backup file...',
      details: {
        fileSize: file.size
      }
    });

    try {
      const formData = new FormData();
      formData.append('file', file);

      // Use XMLHttpRequest for real upload progress tracking
      const jobId = await new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        
        // Track upload progress
        xhr.upload.addEventListener('progress', (e) => {
          if (e.lengthComputable) {
            const percentage = Math.round((e.loaded / e.total) * 100);
            setRestoreProgress({
              status: 'uploading',
              progress: {
                current: e.loaded,
                total: e.total,
                percentage: percentage
              },
              currentStep: 'Uploading backup file...',
              details: {
                fileSize: file.size
              }
            });
          }
        });
        
        xhr.addEventListener('load', () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const response = JSON.parse(xhr.responseText);
              resolve(response.jobId);
            } catch (err) {
              reject(new Error('Invalid response from server'));
            }
          } else {
            // Parse error response from backend
            try {
              const errorResponse = JSON.parse(xhr.responseText);
              reject(new Error(errorResponse.error || `Failed to start restore (${xhr.status})`));
            } catch (err) {
              reject(new Error(`Failed to start restore: ${xhr.responseText || xhr.status}`));
            }
          }
        });
        
        xhr.addEventListener('error', () => {
          reject(new Error('Upload failed'));
        });
        
        xhr.open('POST', '/api/backup/restore/start');
        xhr.send(formData);
      });

      // Track this restore operation
      currentRestoreJobId.current = jobId;
      restoreInitiatedAt.current = new Date();
      
      // Upload complete - close modal
      setRestoreProgress({
        status: 'uploading',
        progress: {
          current: file.size,
          total: file.size,
          percentage: 100
        },
        currentStep: 'Upload complete, validating backup...',
        details: {
          fileSize: file.size
        }
      });
      
      // Close modal after brief delay, then show info toast
      setTimeout(() => {
        setShowRestoreProgress(false);
        showToast('Validating backup file...', 'info');
      }, 1000);
      
      // Start polling immediately (don't wait for loadStatus)
      startRestorePolling();
      
      // Also trigger an immediate status check in background
      loadStatus().catch(() => {
        // Status will be loaded by polling, ignore error
      });
      
    } catch (err) {
      setShowRestoreProgress(false);
      showToast(err instanceof Error ? err.message : 'Failed to start restore', 'error');
      // Clear tracking refs on error
      currentRestoreJobId.current = null;
      restoreInitiatedAt.current = null;
    } finally {
      event.target.value = '';
    }
  };

  // Cancel backup
  const handleCancelBackup = async () => {
    if (!backupStatus?.current?.jobId) return;

    try {
      const jobId = backupStatus.current.jobId;
      
      // Stop polling before cancelling to prevent race condition with completion toast
      if (backupPollInterval) {
        clearInterval(backupPollInterval);
        setBackupPollInterval(null);
      }
      
      const response = await fetch(`/api/backup/cancel/${jobId}`, {
        method: 'DELETE'
      });

      if (!response.ok) throw new Error('Failed to cancel backup');

      // Refresh status
      await loadStatus();
      
      showToast('Backup cancelled successfully', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to cancel backup', 'error');
    }
  };

  // Cancel restore
  const handleCancelRestore = async () => {
    if (!restoreStatus?.current?.jobId) return;

    try {
      const jobId = restoreStatus.current.jobId;
      
      // Stop polling before cancelling to prevent race condition with completion toast
      if (restorePollInterval) {
        clearInterval(restorePollInterval);
        setRestorePollInterval(null);
      }
      
      // Clear restore tracking refs
      currentRestoreJobId.current = null;
      restoreInitiatedAt.current = null;
      
      const response = await fetch(`/api/backup/restore/cancel/${jobId}`, {
        method: 'DELETE'
      });

      if (!response.ok) throw new Error('Failed to cancel restore');

      // Refresh status
      await loadStatus();
      
      showToast('Restore cancelled successfully', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to cancel restore', 'error');
    }
  };

  // Format relative time like sync does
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

  return (
    <div data-platform="neutral" className="mx-auto max-w-5xl pb-4">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-1 text-[#b7c4da]">Configuration</p>
          <h1 className="page-title">Settings</h1>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-ink-muted">
            Connect your profiles, artwork providers and syncing schedule.
          </p>
        </div>
        <button onClick={handleAddProfile} className="btn btn-primary">
          <PlusIcon className="h-4 w-4" />
          Add Profile
        </button>
      </header>

      {loading && (
        <div className="panel mb-5 flex items-center gap-3 p-4 text-sm text-ink-muted">
          <span className="h-2 w-2 animate-pulse rounded-full bg-page-accent" />
          Loading profiles...
        </div>
      )}

      {/* Image Providers */}
      <div className="panel mb-5 p-5 sm:p-6">
        <div className="mb-5 border-b border-white/[0.06] pb-4">
          <h2 className="section-title text-lg">Image Providers</h2>
          <p className="mt-1 text-[13px] text-ink-muted">Optional artwork sources used when platform images are missing.</p>
        </div>
        
        <div className="space-y-4">
          <div>
            <label className="field-label">
              SteamGridDB API Key
              <span className="text-ink-muted font-normal ml-2">(Optional)</span>
            </label>
            <p className="mb-2 text-[13px] leading-relaxed text-ink-muted">
              SteamGridDB provides game cover images as a fallback when Steam CDN images are unavailable.
            </p>
            <div className="relative">
              <input
                type={showSteamGridApiKey ? "text" : "password"}
                value={settings.steamgrid_api_key || ''}
                onChange={(e) => handleSettingChange('steamgrid_api_key', e.target.value)}
                placeholder={configured.steamgrid_api_key ? "Enter new API key" : "SteamGridDB API key"}
                className="field pr-24"
              />
              <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                {configured.steamgrid_api_key && !settings.steamgrid_api_key && (
                  <div className="flex items-center gap-1 text-emerald-400" title="API key is configured">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span className="text-xs font-medium">Configured</span>
                  </div>
                )}
                {settings.steamgrid_api_key && (
                  <button
                    type="button"
                    onClick={() => setShowSteamGridApiKey(!showSteamGridApiKey)}
                    className="text-ink-muted hover:text-ink"
                    aria-label={showSteamGridApiKey ? "Hide API key" : "Show API key"}
                  >
                    {showSteamGridApiKey ? (
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
                      </svg>
                    ) : (
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                    )}
                  </button>
                )}
              </div>
            </div>
            <p className="field-hint">
              Get your free API key from{' '}
              <a 
                href="https://www.steamgriddb.com/profile/preferences/api" 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-page-accent hover:underline"
              >
                steamgriddb.com
              </a>
              . Your API key is encrypted and never displayed. Leave empty to keep your existing key unchanged. After saving your API key, manually trigger a sync for each profile to download missing game images.
            </p>
          </div>

          <div className="mt-5 border-t border-white/[0.06] pt-5">
            <label className="field-label">
              IGDB API Credentials
              <span className="text-ink-muted font-normal ml-2">(Optional)</span>
            </label>
            <p className="mb-2 text-[13px] leading-relaxed text-ink-muted">
              IGDB provides game cover art and artwork as an additional fallback. Requires a free Twitch application (Client ID + Client Secret).
            </p>
            <div className="space-y-3">
              <div>
                <input
                  type="text"
                  value={settings.igdb_client_id || ''}
                  onChange={(e) => handleSettingChange('igdb_client_id', e.target.value)}
                  placeholder="IGDB Client ID"
                  className="field"
                />
              </div>
              <div className="relative">
                <input
                  type={showIgdbClientSecret ? "text" : "password"}
                  value={settings.igdb_client_secret || ''}
                  onChange={(e) => handleSettingChange('igdb_client_secret', e.target.value)}
                  placeholder={configured.igdb_client_secret ? "Enter new Client Secret" : "IGDB Client Secret"}
                  className="field pr-24"
                />
                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                  {configured.igdb_client_secret && !settings.igdb_client_secret && (
                    <div className="flex items-center gap-1 text-emerald-400" title="Client Secret is configured">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span className="text-xs font-medium">Configured</span>
                    </div>
                  )}
                  {settings.igdb_client_secret && (
                    <button
                      type="button"
                      onClick={() => setShowIgdbClientSecret(!showIgdbClientSecret)}
                      className="text-ink-muted hover:text-ink"
                      aria-label={showIgdbClientSecret ? "Hide Client Secret" : "Show Client Secret"}
                    >
                      {showIgdbClientSecret ? (
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
                        </svg>
                      ) : (
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
            <p className="field-hint">
              Register a free Twitch application at{' '}
              <a 
                href="https://dev.twitch.tv/console/apps" 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-page-accent hover:underline"
              >
                dev.twitch.tv
              </a>
              {' '}to get IGDB API access. Both Client ID and Client Secret are required. The Client Secret is encrypted and never displayed.
            </p>
          </div>

          <button
            onClick={handleImageProvidersSettingsSave}
            className="btn btn-primary"
          >
            Save Image Settings
          </button>
        </div>
      </div>

      {/* Settings Components */}
      <div className="space-y-6 mb-6">
        {/* Desktop App Settings */}
        <DesktopSettings onNotify={showToast} />

        {/* Scheduler Settings */}
        <SchedulerSettings
          values={{
            scheduler_enabled: settings.scheduler_enabled || 'false',
            scheduler_cron: settings.scheduler_cron || '0 3 * * *'
          }}
          onChange={handleSettingChange}
          onSave={handleSchedulerSettingsSave}
        />
      </div>

      {/* Xbox OAuth Settings */}
      <div className="panel mb-5 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 mb-1">
          <h2 className="section-title text-lg">Xbox OAuth Settings</h2>
          <a
            href="/xbox-guide"
            className="flex items-center gap-1.5 text-xs text-[var(--xbox-accent)] hover:underline whitespace-nowrap mt-1"
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-3.5 h-3.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9 5.25h.008v.008H12v-.008z" />
            </svg>
            Setup Guide
          </a>
        </div>
        <p className="text-[13px] leading-relaxed text-ink-muted mb-4">
          Configure your Entra app registration to enable Xbox sign-in.
          You need a free Azure account and an app registered at{' '}
          <a
            href="https://entra.microsoft.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--xbox-accent)] hover:underline"
          >
            entra.microsoft.com
          </a>
          . See the <a href="/xbox-guide" className="text-[var(--xbox-accent)] hover:underline">Setup Guide</a> for step-by-step instructions.
        </p>

        <div className="mb-4 space-y-1 rounded-xl border border-white/[0.06] bg-white/[0.022] p-3.5 text-xs text-ink-muted">
          <p>
            <strong className="text-ink">Device-code sign-in:</strong> only the Client ID is required. Enable
            <strong className="text-ink"> Allow public client flows</strong> in the app registration. No secret or redirect URI is needed.
          </p>
          <p>
            <strong className="text-ink">Redirect flow:</strong> fill in the Client Secret and Redirect URI.
            The setup page automatically prefers the redirect flow when both are configured. Remove both
            to use device-code sign-in with only the Client ID.
          </p>
        </div>

        <div className="space-y-4">
          {/* Client ID */}
          <div>
            <label htmlFor="xbox-client-id" className="field-label">
              Application (Client) ID
            </label>
            <input
              id="xbox-client-id"
              type="text"
              value={settings.xbox_client_id || ''}
              onChange={(e) => handleSettingChange('xbox_client_id', e.target.value)}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              className="field"
            />
          </div>

          {/* Client Secret */}
          <div>
            <div className="mb-[0.45rem] flex items-center justify-between gap-3">
              <label htmlFor="xbox-client-secret" className="field-label !mb-0">
                Client Secret
              </label>
              {configured.xbox_client_secret && (
                <button
                  type="button"
                  onClick={() => handleRemoveXboxSetting('xbox_client_secret')}
                  aria-label="Remove Xbox client secret"
                  className="text-xs font-medium text-rose-300 transition hover:text-rose-200"
                >
                  Remove
                </button>
              )}
            </div>
            <div className="relative">
              <input
                id="xbox-client-secret"
                type={showXboxClientSecret ? 'text' : 'password'}
                value={settings.xbox_client_secret || ''}
                onChange={(e) => handleSettingChange('xbox_client_secret', e.target.value)}
                placeholder={configured.xbox_client_secret ? 'Enter new secret to replace' : 'Client secret value'}
                className="field pr-24"
              />
              <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                {configured.xbox_client_secret && !settings.xbox_client_secret && (
                  <div className="flex items-center gap-1 text-emerald-400" title="Client secret is configured">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span className="text-xs font-medium">Configured</span>
                  </div>
                )}
                {settings.xbox_client_secret && (
                  <button
                    type="button"
                    onClick={() => setShowXboxClientSecret(!showXboxClientSecret)}
                    className="text-ink-muted hover:text-ink"
                    aria-label={showXboxClientSecret ? 'Hide secret' : 'Show secret'}
                  >
                    {showXboxClientSecret ? (
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
                      </svg>
                    ) : (
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                    )}
                  </button>
                )}
              </div>
            </div>
            <p className="field-hint">
              Optional for device-code sign-in. Required for the redirect flow. Stored encrypted; leave blank to keep the existing secret, or use Remove to delete it.
            </p>
          </div>

          {/* Redirect URI */}
          <div>
            <div className="mb-[0.45rem] flex items-center justify-between gap-3">
              <label htmlFor="xbox-redirect-uri" className="field-label !mb-0">
                Redirect URI
              </label>
              {configured.xbox_redirect_uri && (
                <button
                  type="button"
                  onClick={() => handleRemoveXboxSetting('xbox_redirect_uri')}
                  aria-label="Remove Xbox redirect URI"
                  className="text-xs font-medium text-rose-300 transition hover:text-rose-200"
                >
                  Remove
                </button>
              )}
            </div>
            <input
              id="xbox-redirect-uri"
              type="text"
              value={settings.xbox_redirect_uri || ''}
              onChange={(e) => handleSettingChange('xbox_redirect_uri', e.target.value)}
              placeholder="http://localhost:8000/api/auth/xbox/callback"
              className="field"
            />
            <p className="field-hint">
              Only needed for the redirect flow. It must exactly match the redirect URI registered in your Entra app.
              Clear the field and save, or use Remove, to delete the stored redirect URI and use device-code sign-in.
              For local use: <code className="break-all rounded bg-white/[0.035] px-1 py-0.5 [overflow-wrap:anywhere]">http://localhost:8000/api/auth/xbox/callback</code>
            </p>
          </div>

          <button
            onClick={handleXboxSettingsSave}
            className="btn btn-primary"
          >
            Save Xbox Settings
          </button>
        </div>
      </div>

      {/* Backup & Restore Section */}
      <div className="panel mb-5 p-5 sm:p-6">
        <div className="mb-5 border-b border-white/[0.06] pb-4">
          <h2 className="section-title text-lg">Backup & Restore</h2>
          <p className="mt-1 text-[13px] text-ink-muted">Keep a portable copy of your profiles, games and artwork.</p>
        </div>
        
        <div className="grid gap-4 md:grid-cols-2">
          {/* Backup Section */}
          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.022] p-4 sm:p-5">
            <h3 className="mb-1.5 text-sm font-semibold text-ink">Backup</h3>
            <p className="text-[13px] leading-relaxed text-ink-muted mb-3">
              Create a complete backup including all data (profiles, games, achievements, settings) and images.
            </p>
            
            {/* Current backup in progress */}
            {backupStatus?.current && (
              <div className="mb-3 p-3 bg-blue-900/20 border border-blue-500/30 rounded">
                <div className="flex items-center justify-between text-sm mb-2">
                  <span className="text-page-accent font-medium">{backupStatus.current.message}</span>
                  <span className="text-page-accent font-bold">{backupStatus.current.progress}%</span>
                </div>
                <div className="w-full bg-white/[0.06] rounded-full h-2">
                  <div 
                    className="progress-fill h-2"
                    style={{ width: `${backupStatus.current.progress}%` }}
                  ></div>
                </div>
                <div className="flex items-center justify-between mt-2">
                  <p className="text-xs text-ink-subtle">Backup is running in the background. You can check back later.</p>
                  <button
                    onClick={handleCancelBackup}
                    className="btn btn-danger btn-sm"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    Cancel
                  </button>
                </div>
              </div>
            )}
            
            {/* Ready to download */}
            {backupStatus?.ready && !backupStatus?.current && (
              <div className="mb-3">
                <div className="flex items-center gap-2 text-sm text-emerald-400 mb-2">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span className="font-medium">Backup ready for download</span>
                </div>
                {backupStatus.lastCompleted && (
                  <p className="text-xs text-ink-subtle mb-3">
                    Created: {formatRelativeTime(backupStatus.lastCompleted.completedAt)}
                    {backupStatus.lastCompleted.downloadedAt && (
                      <span> • Downloaded: {formatRelativeTime(backupStatus.lastCompleted.downloadedAt)}</span>
                    )}
                  </p>
                )}
                <button
                  onClick={handleDownloadBackup}
                  disabled={!!restoreStatus?.current || anySyncInProgress}
                  className="btn btn-primary"
                  title={anySyncInProgress ? 'Download disabled during sync operations' : ''}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
                  </svg>
                  Download Backup
                </button>
              </div>
            )}
            
            {/* Last download info (no backup ready) */}
            {!backupStatus?.ready && !backupStatus?.current && backupStatus?.lastCompleted?.downloadedAt && (
              <p className="text-xs text-ink-subtle mb-3">
                Last backup downloaded: {formatRelativeTime(backupStatus.lastCompleted.downloadedAt)}
              </p>
            )}
            
            {/* Create backup button */}
            {!backupStatus?.current && (
              <button
                onClick={handleCreateBackup}
                disabled={!!backupStatus?.current || !!restoreStatus?.current || anySyncInProgress}
                className="btn btn-primary"
                title={anySyncInProgress ? 'Backup disabled during sync operations' : ''}
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                </svg>
                Create Backup
              </button>
            )}
          </div>

          {/* Restore Section */}
          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.022] p-4 sm:p-5">
            <h3 className="mb-1.5 text-sm font-semibold text-ink">Restore</h3>
            <p className="text-[13px] leading-relaxed text-ink-muted mb-3">
              Upload a backup file to restore all data and images. This will merge with existing data.
            </p>
            
            {/* Current restore in progress */}
            {restoreStatus?.current && (
              <div className="mb-3 p-3 bg-orange-900/20 border border-orange-500/30 rounded">
                <div className="flex items-center justify-between text-sm mb-2">
                  <span className="text-orange-400 font-medium">{restoreStatus.current.message}</span>
                  <span className="text-orange-400 font-bold">{restoreStatus.current.progress}%</span>
                </div>
                <div className="w-full bg-white/[0.06] rounded-full h-2">
                  <div 
                    className="h-2 rounded-full bg-amber-400 transition-all duration-300"
                    style={{ width: `${restoreStatus.current.progress}%` }}
                  ></div>
                </div>
                <div className="flex items-center justify-between mt-2">
                  <p className="text-xs text-ink-subtle">Restore is running in the background. You can check back later.</p>
                  <button
                    onClick={handleCancelRestore}
                    className="btn btn-danger btn-sm"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    Cancel
                  </button>
                </div>
              </div>
            )}
            
            {/* Last restore info */}
            {restoreStatus?.lastCompleted && !restoreStatus?.current && (
              <div className="mb-3 text-sm">
                <div className="flex items-center gap-2 text-emerald-400 mb-1">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span className="font-medium">Last restore: {formatRelativeTime(restoreStatus.lastCompleted.completedAt)}</span>
                </div>
                {restoreStatus.lastCompleted.metadata && (
                  <p className="text-xs text-ink-subtle ml-7">
                    Restored {restoreStatus.lastCompleted.metadata.settings || 0} settings, {restoreStatus.lastCompleted.metadata.profiles || 0} profiles, {restoreStatus.lastCompleted.metadata.games || 0} games, {restoreStatus.lastCompleted.metadata.achievements || 0} achievements, and {restoreStatus.lastCompleted.metadata.images || 0} images
                  </p>
                )}
              </div>
            )}
            
            {/* Upload button */}
            {!restoreStatus?.current && (
              <div className="flex flex-wrap items-center gap-3">
                <label className={`btn btn-secondary ${(backupStatus?.current || restoreStatus?.current || anySyncInProgress) ? 'pointer-events-none opacity-45' : 'cursor-pointer'}`} title={anySyncInProgress ? 'Restore disabled during sync operations' : ''}>
                  <UploadIcon className="h-4 w-4" />
                  Upload Backup File
                  <input
                    type="file"
                    accept=".zip,application/zip,application/x-zip,application/x-zip-compressed"
                    onChange={handleRestoreBackup}
                    disabled={!!backupStatus?.current || !!restoreStatus?.current || anySyncInProgress}
                    className="hidden"
                  />
                </label>
                <span className="text-xs text-ink-subtle">.zip files only</span>
              </div>
            )}
            
            <p className="mt-3 text-xs leading-relaxed text-amber-200/75">
              Warning: Restoring a backup will merge data with existing records. Consider creating a backup first.
            </p>
          </div>
        </div>
      </div>

      {/* Profiles Section */}
      <div className="panel mb-5 p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
          <div>
            <h2 className="section-title text-lg">Profiles</h2>
            <p className="mt-1 text-[13px] text-ink-muted">Manage the accounts contributing to your library.</p>
          </div>
          {profiles.length > 0 && (
            <span className="chip">{profiles.length} connected</span>
          )}
        </div>

        {!loading && profiles.length === 0 && (
          <div className="text-center py-12">
            <p className="text-ink-muted">No profiles configured.</p>
            <button
              onClick={handleAddProfile}
              className="btn btn-primary mt-4"
            >
              Add Your First Profile
            </button>
          </div>
        )}

        <div className="space-y-4">
          {profiles.map((profile) => (
            <div
              key={profile._id}
              className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-4 sm:p-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-2 flex-wrap">
                    <span
                      className="px-3 py-1 rounded-full text-sm font-semibold whitespace-nowrap"
                      style={{
                        backgroundColor: `${platformColors[profile.platform]}20`,
                        color: platformColors[profile.platform],
                        border: `1px solid ${platformColors[profile.platform]}`,
                      }}
                    >
                      {platformNames[profile.platform]}
                    </span>
                    <h3 className="section-title text-lg break-words">{profile.displayName}</h3>
                    {/* T026: Xbox re-auth badge */}
                    {profile.platform === 'xbox' &&
                      profile.credentials?.expiresAt &&
                      new Date(profile.credentials.expiresAt) < new Date() && (
                        <span
                          className="px-2 py-0.5 rounded text-xs font-semibold bg-yellow-900/40 text-amber-300 border border-yellow-600 whitespace-nowrap"
                          title="Xbox token has expired. Re-connect Xbox in setup to resume syncing."
                        >
                          Token expired
                        </span>
                      )}
                  </div>
                  <p className="text-[13px] leading-relaxed text-ink-muted break-all">Profile ID: {profile.profileId}</p>
                  <p className="text-xs text-ink-subtle mt-2">
                    Added: {new Date(profile.createdAt).toLocaleDateString()}
                  </p>
                </div>
                
                <div className="flex gap-2 flex-shrink-0 sm:self-start">
                  <button
                    onClick={() => router.push(`/settings/edit?id=${encodeURIComponent(profile._id)}`)}
                    disabled={!!backupStatus?.current || !!restoreStatus?.current || !!profileSyncStatus[profile._id]}
                    className="btn btn-secondary btn-sm"
                    title={backupStatus?.current || restoreStatus?.current ? 'Cannot edit profile during backup/restore operations' : profileSyncStatus[profile._id] ? 'Cannot edit profile during sync' : ''}
                  >
                    Edit
                  </button>
                  {deleteConfirm === profile._id ? (
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleDelete(profile._id)}
                        disabled={!!backupStatus?.current || !!restoreStatus?.current || !!profileSyncStatus[profile._id]}
                        className="btn btn-danger btn-sm"
                        title={backupStatus?.current || restoreStatus?.current || profileSyncStatus[profile._id] ? 'Cannot delete profile during backup/restore or sync operations' : ''}
                      >
                        Confirm
                      </button>
                      <button
                        onClick={() => setDeleteConfirm(null)}
                        className="btn btn-secondary btn-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setDeleteConfirm(profile._id)}
                      disabled={!!backupStatus?.current || !!restoreStatus?.current || !!profileSyncStatus[profile._id]}
                      className="btn btn-ghost btn-sm !text-rose-300"
                      title={backupStatus?.current || restoreStatus?.current || profileSyncStatus[profile._id] ? 'Cannot delete profile during backup/restore or sync operations' : ''}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>

              {/* Sync Controls */}
              <ProfileSyncControls
                profileId={profile._id}
                platform={profile.platform}
                lastSync={syncRuns[profile._id]}
                onSyncComplete={() => {
                  loadSyncRuns();
                  // Immediately check sync status to disable button
                  setTimeout(() => {
                    checkAnySyncInProgress();
                  }, 500);
                }}
                onToast={showToast}
                disabled={!!backupStatus?.current || !!restoreStatus?.current || !!profileSyncStatus[profile._id]}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Toast Notification */}
      {toast.visible && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={hideToast}
        />
      )}

      {/* T065: Backup Progress Modal */}
      <BackupProgressModal
        isOpen={showBackupProgress}
        onClose={() => {
          setShowBackupProgress(false);
        }}
        currentProgress={backupProgress}
      />

      {/* T066: Restore Progress Modal */}
      <RestoreProgressModal
        isOpen={showRestoreProgress}
        onClose={() => {
          setShowRestoreProgress(false);
        }}
        currentProgress={restoreProgress}
      />
    </div>
  );
}
