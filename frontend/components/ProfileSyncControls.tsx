'use client';

import { useState } from 'react';
import { apiClient } from '../services/apiClient';

interface ProfileSyncControlsProps {
  profileId: string;
  platform: string;
  lastSync?: {
    completedAt: string;
    status: 'success' | 'failed';
  };
  onSyncComplete?: () => void;
  onToast?: (message: string, type: 'success' | 'error' | 'info') => void;
  disabled?: boolean;
}

export default function ProfileSyncControls({
  profileId,
  platform,
  lastSync,
  onSyncComplete,
  onToast,
  disabled = false,
}: ProfileSyncControlsProps) {
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  const handleSync = async () => {
    setSyncing(true);
    setError('');

    try {
      await apiClient.post(`/sync/${platform}?profileId=${profileId}`, {});
      if (onToast) {
        onToast('Sync started successfully', 'success');
      }
      if (onSyncComplete) {
        onSyncComplete();
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Sync failed';
      setError(errorMessage);
      if (onToast) {
        onToast(errorMessage, 'error');
      }
    } finally {
      setSyncing(false);
    }
  };

  const formatLastSync = (date: string) => {
    const syncDate = new Date(date);
    const now = new Date();
    const diffMs = now.getTime() - syncDate.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return syncDate.toLocaleDateString();
  };

  return (
    <div className="rounded-xl border border-white/[0.055] bg-black/15 p-3.5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          {lastSync ? (
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  lastSync.status === 'success' ? 'bg-emerald-400' : 'bg-rose-400'
                }`}
              />
              <span>Synced: {formatLastSync(lastSync.completedAt)}</span>
              {lastSync.status === 'success' ? (
                <span className="text-emerald-400">✓</span>
              ) : (
                <span className="text-rose-400">✗</span>
              )}
            </div>
          ) : !syncing ? (
            <p className="text-xs text-ink-subtle">Never synced</p>
          ) : (
            <p className="text-xs text-ink-muted">Syncing in progress...</p>
          )}
        </div>
        <button
          onClick={handleSync}
          disabled={syncing || disabled}
          className="btn btn-secondary w-full shrink-0 sm:w-auto"
          title={disabled ? 'Sync disabled during backup/restore operations or when another sync is in progress' : ''}
        >
          {syncing ? 'Syncing...' : 'Sync Now'}
        </button>
      </div>
    </div>
  );
}
