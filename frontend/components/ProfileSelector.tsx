'use client';

import { useEffect, useRef, useState } from 'react';
import { apiClient } from '../services/apiClient';
import { StarIcon } from './icons';

interface Profile {
  _id: string;
  platform: 'steam' | 'xbox' | 'playstation';
  profileId: string;
  displayName: string;
  isDefault?: boolean;
}

export interface SelectedProfileSummary {
  _id: string;
  profileId: string;
  displayName: string;
}

interface ProfileSelectorProps {
  platform: 'steam' | 'xbox' | 'playstation';
  selectedProfileId?: string;
  onSelectProfile: (profileId: string) => void;
  onError?: (error: string) => void;
  onProfilesLoaded?: (count: number) => void;
  /** Reports the currently selected profile so page chrome can show its platform ID. */
  onSelectedProfileChange?: (profile: SelectedProfileSummary | null) => void;
  /** Increment to force a profile data reload (e.g. after sync completes) */
  reloadTrigger?: number;
}

export default function ProfileSelector({
  platform,
  selectedProfileId,
  onSelectProfile,
  onError,
  onProfilesLoaded,
  onSelectedProfileChange,
  reloadTrigger,
}: ProfileSelectorProps) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const onSelectedProfileChangeRef = useRef(onSelectedProfileChange);

  useEffect(() => {
    onSelectedProfileChangeRef.current = onSelectedProfileChange;
  }, [onSelectedProfileChange]);

  useEffect(() => {
    const selected = profiles.find((profile) => profile._id === selectedProfileId);
    onSelectedProfileChangeRef.current?.(
      selected
        ? { _id: selected._id, profileId: selected.profileId, displayName: selected.displayName }
        : null,
    );
  }, [profiles, selectedProfileId]);

  useEffect(() => {
    loadProfiles();
  }, [platform, reloadTrigger]);

  const loadProfiles = async () => {
    setLoading(true);
    setError('');
    try {
      const allProfiles = await apiClient.get<Profile[]>('/profiles');
      const platformProfiles = allProfiles.filter((p) => p.platform === platform);
      setProfiles(platformProfiles);

      if (onProfilesLoaded) {
        onProfilesLoaded(platformProfiles.length);
      }

      // Auto-select: prefer the default profile, then fall back to first
      if (!selectedProfileId && platformProfiles.length > 0) {
        const defaultProfile = platformProfiles.find((p) => p.isDefault);
        onSelectProfile(defaultProfile ? defaultProfile._id : platformProfiles[0]._id);
      }
    } catch (error) {
      console.error('Failed to load profiles:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to load profiles';
      setError(errorMessage);
      if (onError) {
        onError(errorMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const setAsDefault = async (profileId: string) => {
    try {
      await apiClient.patch(`/profiles/${profileId}/default`, {});
      setProfiles((prev) =>
        prev.map((p) => ({ ...p, isDefault: p._id === profileId }))
      );
    } catch (err) {
      console.error('Failed to set default profile:', err);
    }
  };

  if (loading) {
    return (
      <div className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 text-xs text-ink-subtle">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ink-subtle" />
        Loading profiles...
      </div>
    );
  }

  if (error) {
    return null; // Let parent handle error display
  }

  if (profiles.length === 0) {
    return null;
  }

  if (profiles.length === 1) {
    return (
      <div className="inline-flex min-w-0 items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.025] py-1.5 pl-1.5 pr-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-page-accent text-xs font-bold text-page-accent">
          {(profiles[0].displayName || '?').charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0">
          <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-subtle">
            Profile
          </span>
          <span className="block max-w-[150px] truncate text-[13px] font-semibold leading-tight text-ink">
            {profiles[0].displayName || profiles[0].profileId || 'Profile'}
          </span>
        </span>
      </div>
    );
  }

  const selectedProfile = profiles.find((p) => p._id === selectedProfileId);
  const isSelectedDefault = selectedProfile?.isDefault;

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <label htmlFor="profile-select" className="sr-only">
        Profile:
      </label>
      <select
        id="profile-select"
        value={selectedProfileId || ''}
        onChange={(e) => onSelectProfile(e.target.value)}
        className="field !min-h-10 !w-auto max-w-[190px] !rounded-xl !py-2 !pl-3 !pr-8 text-[13px] font-semibold"
      >
        {profiles.map((profile) => (
          <option key={profile._id} value={profile._id}>
            {profile.displayName}
          </option>
        ))}
      </select>
      {selectedProfileId && !isSelectedDefault && (
        <button
          onClick={() => setAsDefault(selectedProfileId)}
          className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-subtle transition hover:bg-white/[0.06] hover:text-amber-300"
          title="Set as default profile"
          aria-label="Set as default profile"
        >
          <StarIcon className="h-[18px] w-[18px]" />
        </button>
      )}
      {selectedProfileId && isSelectedDefault && (
        <span
          className="flex h-10 w-10 items-center justify-center text-amber-300"
          title="Default profile"
          aria-label="Default profile"
        >
          <StarIcon filled className="h-[18px] w-[18px]" />
        </span>
      )}
    </div>
  );
}
