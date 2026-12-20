'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { setupMockApi } from '../services/demo/mockApi';

interface Profile {
  _id: string;
  platform: string;
  profileId: string;
  displayName: string;
}

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') {
      (window as any).__DEMO_MODE__ = true;
      setupMockApi();
    }
    async function checkProfiles() {
      try {
        const response = await fetch('/api/profiles');
        if (!response.ok) {
          throw new Error('Failed to fetch profiles');
        }

        const profiles: Profile[] = await response.json();

        if (profiles.length === 0) {
          router.push('/settings');
          return;
        }

        const platforms = new Set(profiles.map(p => p.platform));

        if (platforms.has('steam')) {
          router.push('/steam');
        } else if (platforms.has('xbox')) {
          router.push('/xbox');
        } else if (platforms.has('playstation')) {
          router.push('/playstation');
        } else {
          router.push('/settings');
        }
      } catch (error) {
        console.error('Error checking profiles:', error);
        router.push('/settings');
      }
    }

    checkProfiles();
  }, [router]);

  return (
    <div className="flex min-h-[70dvh] flex-col items-center justify-center text-center">
      <div className="relative mb-6 h-14 w-14">
        <span className="absolute inset-0 rounded-2xl border border-white/10 bg-white/[0.035]" />
        <span className="absolute inset-0 flex items-end justify-center gap-1 pb-4">
          <span className="h-3.5 w-1.5 animate-pulse rounded-full bg-[var(--steam-accent)]" />
          <span className="h-5 w-1.5 animate-pulse rounded-full bg-[var(--xbox-accent)] [animation-delay:120ms]" />
          <span className="h-7 w-1.5 animate-pulse rounded-full bg-[var(--playstation-accent)] [animation-delay:240ms]" />
        </span>
      </div>
      <h1 className="page-title">Opening your library</h1>
      <p className="mt-2 text-sm text-ink-muted">Checking your connected profiles…</p>
    </div>
  );
}
