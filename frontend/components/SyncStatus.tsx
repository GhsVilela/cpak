'use client';

import { useState, useEffect } from 'react';

interface SyncStatusProps {
  platform: 'steam' | 'xbox' | 'playstation';
  profileId?: string;
}

export default function SyncStatus({ platform, profileId }: SyncStatusProps) {
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  const triggerSync = async () => {
    setSyncing(true);
    setError('');

    try {
      const query = profileId ? `?profileId=${profileId}` : '';
      const response = await fetch(`/api/sync/${platform}${query}`, {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error('Sync failed');
      }

      // Poll for completion (simplified - should use websockets in production)
      setTimeout(() => {
        setSyncing(false);
      }, 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed');
      setSyncing(false);
    }
  };

  return (
    <div className="panel p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="section-title">Sync Status</h3>
          <p className="mt-1 text-[13px] text-ink-muted">
            {syncing ? 'Syncing...' : 'Ready'}
          </p>
        </div>
        <button onClick={triggerSync} disabled={syncing} className="btn btn-primary">
          {syncing ? 'Syncing...' : 'Sync Now'}
        </button>
      </div>
      {error && <div className="notice notice-danger mt-3">{error}</div>}
    </div>
  );
}
