'use client';

import { useState, useEffect, Suspense, type CSSProperties } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { apiClient } from '../../services/apiClient';
import {
  AlertTriangleIcon,
  ChevronLeftIcon,
  EyeIcon,
  EyeOffIcon,
  PlatformMark,
} from '../../components/icons';

type Platform = 'steam' | 'xbox' | 'playstation';
type XboxAuthMode = 'none' | 'device_code' | 'auth_code';
type PendingAuthProvider = 'steam' | 'xbox';

interface PendingProviderAuth {
  provider: PendingAuthProvider;
  state: string;
  url: string;
}

interface XboxDeviceFlow {
  flowId: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
}

const VALID_PLATFORMS: Platform[] = ['steam', 'xbox', 'playstation'];
const NPSSO_HELPER_BOOKMARKLET = "javascript:(async()=>{try{const r=await fetch('https://ca.account.sony.com/api/v1/ssocookie',{credentials:'include'});const j=await r.json();prompt('Copy your NPSSO token:',j.npsso||JSON.stringify(j));}catch(e){alert('Could not read NPSSO. Sign in to PlayStation first.');}})()";

function SetupPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const platformParam = searchParams.get('platform') as Platform | null;
  const initialPlatform: Platform =
    platformParam && VALID_PLATFORMS.includes(platformParam) ? platformParam : 'steam';

  // Platform selector
  const [selectedPlatform, setSelectedPlatform] = useState<Platform>(initialPlatform);

  const steamIdFromUrl = searchParams.get('steamId') ?? '';
  const steamSignedIn = searchParams.get('steamSignedIn') === '1';
  const steamAuthError = searchParams.get('steamError');

  // Steam form state
  const [steamApiKey, setSteamApiKey] = useState('');
  const [steamId, setSteamId] = useState(steamIdFromUrl);
  const [steamAuthLoading, setSteamAuthLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showSteamApiKey, setShowSteamApiKey] = useState(false);

  // PlayStation form state
  const [npssoToken, setNpssoToken] = useState('');
  const [showNpssoToken, setShowNpssoToken] = useState(false);
  const [npssoHelperCopied, setNpssoHelperCopied] = useState(false);

  // Xbox OAuth config check
  const [xboxAuthMode, setXboxAuthMode] = useState<XboxAuthMode>('none');
  const [xboxConfigLoaded, setXboxConfigLoaded] = useState(false);
  const [xboxDevice, setXboxDevice] = useState<XboxDeviceFlow | null>(null);
  const [xboxStatus, setXboxStatus] = useState('');
  const [pendingAuth, setPendingAuth] = useState<PendingProviderAuth | null>(null);

  useEffect(() => {
    apiClient.getAllSettings().then(({ settings }) => {
      const map = Object.fromEntries(settings.map((s) => [s.key, s]));
      const hasClientId = !!(map['xbox_client_id']?.value);
      const hasSecret = !!(map['xbox_client_secret']); // secret: present = configured
      const hasRedirectUri = !!(map['xbox_redirect_uri']?.value);

      if (!hasClientId) {
        setXboxAuthMode('none');
      } else if (hasSecret && hasRedirectUri) {
        setXboxAuthMode('auth_code');
      } else {
        setXboxAuthMode('device_code');
      }
      setXboxConfigLoaded(true);
    }).catch(() => {
      setXboxAuthMode('none');
      setXboxConfigLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!xboxDevice) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const result = await apiClient.get<{
          status: string;
          profileId?: string;
          error?: string;
          retryAfter?: number;
        }>(`/auth/xbox/device/poll?flowId=${encodeURIComponent(xboxDevice.flowId)}`);

        if (cancelled) return;

        if (result.status === 'complete' && result.profileId) {
          setXboxDevice(null);
          router.push(`/xbox?profileId=${result.profileId}`);
          return;
        }

        if (result.status === 'pending' || result.status === 'slow_down') {
          setXboxStatus('Waiting for Microsoft approval...');
          const retryAfter = result.retryAfter ?? xboxDevice.interval ?? 5;
          timer = setTimeout(poll, retryAfter * 1000);
          return;
        }

        setXboxDevice(null);
        setError(result.error || 'Xbox sign-in expired. Please start again.');
      } catch (err) {
        if (cancelled) return;
        setXboxDevice(null);
        setError(err instanceof Error ? err.message : 'Xbox sign-in failed.');
      }
    };

    void poll();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [xboxDevice, router]);

  useEffect(() => {
    if (!pendingAuth) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const result = await apiClient.get<{
          status: string;
          steamId?: string;
          profileId?: string;
          error?: string;
        }>(`/auth/${pendingAuth.provider}/status?state=${encodeURIComponent(pendingAuth.state)}`);

        if (cancelled) return;

        if (result.status === 'complete') {
          if (pendingAuth.provider === 'steam' && result.steamId) {
            setSteamId(result.steamId);
            setSteamAuthLoading(false);
          } else if (pendingAuth.provider === 'xbox' && result.profileId) {
            setLoading(false);
            setPendingAuth(null);
            router.push(`/xbox?profileId=${result.profileId}`);
            return;
          }
          setPendingAuth(null);
          return;
        }

        if (result.status === 'pending') {
          timer = setTimeout(poll, 1500);
          return;
        }

        setPendingAuth(null);
        setSteamAuthLoading(false);
        setLoading(false);
        setError(result.error || 'Sign-in expired. Please try again.');
      } catch (err) {
        if (cancelled) return;
        setPendingAuth(null);
        setSteamAuthLoading(false);
        setLoading(false);
        setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
      }
    };

    void poll();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [pendingAuth, router]);

  const cancelPendingAuth = () => {
    setPendingAuth(null);
    setSteamAuthLoading(false);
    setLoading(false);
    setError('');
  };

  const handleSteamSignIn = async () => {
    setSteamAuthLoading(true);
    setError('');

    try {
      const response = await apiClient.get<{ url: string; state: string }>(
        `/auth/steam/start?redirectTo=${encodeURIComponent('/setup?platform=steam')}`,
      );
      window.open(response.url, '_blank', 'noopener,noreferrer');
      setPendingAuth({ provider: 'steam', state: response.state, url: response.url });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start Steam sign-in');
      setSteamAuthLoading(false);
    }
  };

  const handleSteamSetup = async () => {
    if (!steamApiKey || !steamId) {
      setError('Steam API Key and Steam ID are required');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const profileData = {
        platform: 'steam' as const,
        profileId: steamId,
        displayName: `Steam User ${steamId}`,
        credentials: {
          steamApiKey,
        },
      };

      const createdProfile = await apiClient.post<{ _id: string }>('/profiles', profileData);

      // Trigger initial sync using the MongoDB _id
      await apiClient.post(`/sync/steam?profileId=${createdProfile._id}`);

      // Go directly to the games page for the newly added profile
      router.push(`/steam?profileId=${createdProfile._id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to setup Steam profile');
    } finally {
      setLoading(false);
    }
  };

  const handlePlayStationSetup = async () => {
    if (!npssoToken.trim()) {
      setError('NPSSO token is required');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // Validate NPSSO before creating the profile
      const validation = await apiClient.post<{ valid: boolean; accountId?: string; onlineId?: string; error?: string }>(
        '/auth/playstation/validate',
        { npssoToken: npssoToken.trim() },
      );

      if (!validation.valid || !validation.accountId) {
        setError(validation.error ?? 'Invalid NPSSO token. Make sure you copied it correctly.');
        return;
      }

      // Create the profile (backend exchanges NPSSO → OAuth internally)
      const created = await apiClient.post<{ _id: string }>('/profiles', {
        platform: 'playstation' as const,
        profileId: validation.accountId,
        displayName: validation.onlineId ?? validation.accountId,
        npssoToken: npssoToken.trim(),
      });

      // Trigger initial sync
      await apiClient.post(`/sync/playstation?profileId=${created._id}`, {});

      router.push(`/playstation?profileId=${created._id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to setup PlayStation profile');
    } finally {
      setLoading(false);
    }
  };

  const handleXboxSignIn = async () => {
    setLoading(true);
    setError('');
    setXboxStatus('');

    try {
      if (xboxAuthMode === 'device_code') {
        const flow = await apiClient.post<XboxDeviceFlow>('/auth/xbox/device/start');
        setXboxDevice(flow);
        setXboxStatus('Waiting for Microsoft approval...');
      } else if (xboxAuthMode === 'auth_code') {
        const response = await apiClient.get<{ url: string; state: string }>('/auth/xbox/url?redirectTo=/xbox');
        window.open(response.url, '_blank', 'noopener,noreferrer');
        setPendingAuth({ provider: 'xbox', state: response.state, url: response.url });
      } else {
        setError('Xbox OAuth is not configured. Add a Client ID in Settings → Xbox OAuth Settings.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start Xbox authentication');
    } finally {
      setLoading(false);
    }
  };

  const copyNpssoHelper = async () => {
    try {
      await navigator.clipboard.writeText(NPSSO_HELPER_BOOKMARKLET);
      setNpssoHelperCopied(true);
      setTimeout(() => setNpssoHelperCopied(false), 2500);
    } catch {
      setError('Could not copy the helper. You can still follow the steps below.');
    }
  };

  const platforms: { id: Platform; label: string; color: string; rgb: string }[] = [
    { id: 'steam', label: 'Steam', color: 'var(--steam-accent)', rgb: '94 184 255' },
    { id: 'xbox', label: 'Xbox', color: 'var(--xbox-accent)', rgb: '155 234 58' },
    { id: 'playstation', label: 'PlayStation', color: 'var(--playstation-accent)', rgb: '91 155 255' },
  ];

  return (
    <div data-platform="neutral" className="mx-auto max-w-5xl pb-4">
      <button
        type="button"
        onClick={() => router.push('/settings')}
        className="group mb-5 inline-flex items-center gap-1.5 rounded-lg py-1 text-[13px] font-semibold text-ink-muted transition hover:text-ink"
      >
        <ChevronLeftIcon className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
        Back to settings
      </button>

      <header className="mb-6">
        <p className="eyebrow mb-1 text-[#b7c4da]">New connection</p>
        <h1 className="page-title">Add Account</h1>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-muted">
          Choose a platform and connect your profile. Your data stays local to this cpak instance.
        </p>
      </header>

      {/* Platform cards */}
      <div className="mb-5 grid grid-cols-3 gap-2 sm:gap-3" role="group" aria-label="Choose a platform">
        {platforms.map((platform) => {
          const selected = selectedPlatform === platform.id;
          return (
            <button
              key={platform.id}
              type="button"
              onClick={() => { setSelectedPlatform(platform.id); setError(''); router.replace(`/setup?platform=${platform.id}`); }}
              className={`group relative flex min-h-[94px] flex-col items-center justify-center gap-2.5 rounded-2xl border px-2 py-3.5 text-center transition-all sm:min-h-[104px] ${
                selected
                  ? 'border-page-accent bg-page-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]'
                  : 'border-white/[0.07] bg-white/[0.025] hover:border-white/[0.14] hover:bg-white/[0.045]'
              }`}
              style={{ '--platform-accent': platform.color, '--platform-accent-rgb': platform.rgb } as CSSProperties}
              aria-label={platform.label}
              aria-pressed={selected}
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                  selected
                    ? 'border-white/10 bg-white/[0.07] text-page-accent'
                    : 'border-white/[0.06] bg-white/[0.035] text-ink-muted group-hover:text-ink'
                }`}
              >
                <PlatformMark platform={platform.id} className="h-[18px] w-[18px]" />
              </span>
              <span className={`text-[13px] font-semibold ${selected ? 'text-ink' : 'text-ink-muted'}`}>
                {platform.label}
              </span>
              {selected && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-5 bottom-0 h-[2px] rounded-t-full"
                  style={{ backgroundColor: platform.color }}
                />
              )}
            </button>
          );
        })}
      </div>

      <section data-platform={selectedPlatform} className="panel p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-3 border-b border-white/[0.06] pb-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-page-accent text-page-accent">
            <PlatformMark platform={selectedPlatform} className="h-[18px] w-[18px]" />
          </span>
          <div>
            <h2 className="section-title text-lg">
              {selectedPlatform === 'steam' && 'Steam Configuration'}
              {selectedPlatform === 'xbox' && 'Xbox Sign In'}
              {selectedPlatform === 'playstation' && 'PlayStation Sign In'}
            </h2>
            <p className="mt-0.5 text-xs text-ink-subtle">
              {selectedPlatform === 'steam' && 'Connect with your Steam Web API credentials'}
              {selectedPlatform === 'xbox' && 'Authenticate with your Microsoft account'}
              {selectedPlatform === 'playstation' && 'Connect with a PlayStation NPSSO token'}
            </p>
          </div>
        </div>

        {/* Steam Form */}
        {selectedPlatform === 'steam' && (
          <div className="space-y-5">
            <div className="panel space-y-3 p-4">
              <p className="text-[13px] leading-relaxed text-ink-muted">
                Sign in through Steam to fill in your Steam ID automatically. cpak talks to Steam directly;
                no account data is sent to a cpak server.
              </p>
              <button
                type="button"
                onClick={handleSteamSignIn}
                disabled={steamAuthLoading}
                className="btn btn-primary w-full"
              >
                {pendingAuth?.provider === 'steam'
                  ? 'Waiting for Steam sign-in...'
                  : steamAuthLoading
                    ? 'Starting Steam sign-in...'
                    : 'Sign in through Steam'}
              </button>

              {pendingAuth?.provider === 'steam' && (
                <div className="space-y-2 border-t border-white/[0.06] pt-3">
                  <p className="text-xs leading-relaxed text-ink-subtle">
                    Complete the sign-in in the browser tab we opened. This window will update automatically.
                  </p>
                  <a
                    href={pendingAuth.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-center text-xs font-medium text-page-accent hover:underline"
                  >
                    Open Steam again
                  </a>
                  <button
                    type="button"
                    onClick={cancelPendingAuth}
                    className="btn btn-secondary w-full"
                  >
                    Cancel sign-in
                  </button>
                </div>
              )}

              <p className="text-xs leading-relaxed text-ink-subtle">
                Steam sign-in only provides your Steam ID. A Steam Web API key is still needed for achievements.
              </p>
            </div>

            {steamSignedIn && (
              <div className="notice notice-accent">
                Steam sign-in successful. Your Steam ID has been filled in below.
              </div>
            )}
            {steamAuthError && (
              <div role="alert" className="notice notice-danger">{steamAuthError}</div>
            )}

            <div>
              <label htmlFor="steam-id" className="field-label">Steam ID</label>
              <input
                id="steam-id"
                type="text"
                value={steamId}
                onChange={(e) => setSteamId(e.target.value)}
                className="field"
                placeholder="Enter your Steam ID (64-bit)"
              />
              <p className="field-hint">
                Find your Steam ID at{' '}
                <a href="https://steamid.io/" target="_blank" rel="noopener noreferrer" className="font-medium text-page-accent hover:underline">
                  steamid.io
                </a>
              </p>
            </div>

            <div>
              <label htmlFor="steam-api-key" className="field-label">Steam API Key</label>
              <div className="relative">
                <input
                  id="steam-api-key"
                  type={showSteamApiKey ? 'text' : 'password'}
                  value={steamApiKey}
                  onChange={(e) => setSteamApiKey(e.target.value)}
                  className="field !pr-12"
                  placeholder="Enter your Steam API key"
                />
                <button
                  type="button"
                  onClick={() => setShowSteamApiKey(!showSteamApiKey)}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-ink-subtle transition hover:bg-white/[0.06] hover:text-ink"
                  aria-label={showSteamApiKey ? 'Hide API Key' : 'Show API Key'}
                >
                  {showSteamApiKey ? <EyeOffIcon className="h-[18px] w-[18px]" /> : <EyeIcon className="h-[18px] w-[18px]" />}
                </button>
              </div>
              <p className="field-hint">
                Get your API key from{' '}
                <a href="https://steamcommunity.com/dev/apikey" target="_blank" rel="noopener noreferrer" className="font-medium text-page-accent hover:underline">
                  steamcommunity.com/dev/apikey
                </a>
              </p>
            </div>

            <div className="notice notice-warning">
              <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 space-y-2">
                <h3 className="text-[13px] font-semibold text-ink">Important: Sync Details</h3>
                <p className="text-xs leading-relaxed">
                  Your Steam profile must be set to <strong className="text-ink">Public</strong> for achievement syncing to work properly.
                </p>
                <p className="text-xs leading-relaxed text-ink-muted">
                  If you experience sync issues or some games don&apos;t appear after syncing, verify if your profile is set to
                  Public. Steam may not return free-to-play games when profiles are set to Private or Friends Only.
                </p>
                <p className="text-xs leading-relaxed text-ink-muted">
                  Go to{' '}
                  <a href="https://steamcommunity.com/my/edit/settings" target="_blank" rel="noopener noreferrer" className="font-medium text-page-accent hover:underline">
                    Privacy Settings
                  </a>{' '}
                  and set both <strong className="text-ink">&quot;My profile&quot;</strong> and{' '}
                  <strong className="text-ink">&quot;Game details&quot;</strong> to Public.
                </p>
                <p className="text-xs leading-relaxed text-ink-muted">
                  Some unlocked achievements may not be synced due to <strong className="text-ink">revoked licenses</strong> from a{' '}
                  <strong className="text-ink">refunded</strong> game, a{' '}
                  <strong className="text-ink">limited-time free-to-play</strong> campaign, or no longer being part of a{' '}
                  <strong className="text-ink">family sharing</strong> group.
                </p>
              </div>
            </div>

            {error && <div role="alert" className="notice notice-danger">{error}</div>}

            <button onClick={handleSteamSetup} disabled={loading} className="btn btn-primary btn-lg w-full">
              {loading ? 'Setting up...' : 'Setup Steam Profile'}
            </button>
          </div>
        )}

        {/* Xbox Form */}
        {selectedPlatform === 'xbox' && (
          <div className="space-y-5">
            <p className="text-[13px] leading-relaxed text-ink-muted">
              Sign in with your Microsoft account to connect your Xbox profile. Your Xbox achievement history
              will be synced automatically.
            </p>

            <div className="notice">
              <div className="min-w-0 space-y-2">
                <p>
                  <strong className="text-ink">Before you connect:</strong>{' '}
                  {xboxAuthMode === 'device_code'
                    ? 'device-code sign-in only needs an Entra public-client ID. No client secret or redirect URI is required.'
                    : 'the redirect flow requires an Entra app registration.'}
                </p>
                <p>
                  Configure this in{' '}
                  <a href="/settings" className="font-medium text-page-accent hover:underline">
                    Settings → Xbox OAuth Settings
                  </a>
                  . A Client ID is always required; the secret and redirect URI are only used for the redirect flow.
                </p>
              </div>
            </div>

            <div className="notice notice-warning">
              <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <h3 className="mb-1.5 text-[13px] font-semibold text-ink">Important: First Sync Duration</h3>
                <p className="mb-2 text-xs leading-relaxed">
                  Achievement icons for <strong className="text-ink">modern Xbox titles</strong> (Xbox One and later) are served as
                  high-resolution images (1080p or higher, typically 5–10 MB each). During the{' '}
                  <strong className="text-ink">first sync</strong>, cpak downloads every icon and automatically crops and resizes it
                  for local storage, this can take a while depending on your internet connection and how many games you have.
                </p>
                <p className="text-xs leading-relaxed text-ink-muted">
                  Subsequent syncs skip any icons that are already stored locally, so only new achievements will be downloaded.
                </p>
              </div>
            </div>

            {error && <div role="alert" className="notice notice-danger">{error}</div>}

            {xboxConfigLoaded && xboxAuthMode === 'none' && (
              <div className="notice notice-warning">
                <div className="min-w-0">
                  Xbox OAuth is not configured. Please go to{' '}
                  <a href="/settings" className="font-medium underline">Settings → Xbox OAuth Settings</a>{' '}
                  and enter a <strong className="text-ink">Client ID</strong> before signing in. Device-code
                  sign-in does not need a client secret or redirect URI.
                </div>
              </div>
            )}

            {xboxDevice && (
              <div className="panel space-y-3 p-5">
                <p className="text-sm leading-relaxed text-ink-muted">
                  Enter this code at{' '}
                  <a
                    href={xboxDevice.verificationUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-page-accent hover:underline"
                  >
                    {xboxDevice.verificationUri.replace(/^https?:\/\//, '')}
                  </a>{' '}
                  using your Microsoft account:
                </p>
                <div className="text-center font-mono text-3xl font-bold tracking-[0.25em] text-ink">
                  {xboxDevice.userCode}
                </div>
                <p className="text-center text-xs text-ink-subtle">{xboxStatus}</p>
                <button
                  type="button"
                  onClick={() => {
                    setXboxDevice(null);
                    setXboxStatus('');
                  }}
                  className="btn btn-secondary w-full"
                >
                  Cancel sign-in
                </button>
              </div>
            )}

            {pendingAuth?.provider === 'xbox' && (
              <div className="panel space-y-2 p-4">
                <p className="text-sm leading-relaxed text-ink-muted">
                  Complete the sign-in in the browser tab we opened. This window will update automatically.
                </p>
                <a
                  href={pendingAuth.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-center text-xs font-medium text-page-accent hover:underline"
                >
                  Open Microsoft sign-in again
                </a>
                <button
                  type="button"
                  onClick={cancelPendingAuth}
                  className="btn btn-secondary w-full"
                >
                  Cancel sign-in
                </button>
              </div>
            )}

            {!xboxDevice && pendingAuth?.provider !== 'xbox' && (
              <button
                onClick={handleXboxSignIn}
                disabled={loading || !xboxConfigLoaded || xboxAuthMode === 'none'}
                title={xboxAuthMode === 'none' ? 'Configure Xbox OAuth settings first' : undefined}
                className="btn btn-primary btn-lg w-full"
              >
                {loading
                  ? (xboxAuthMode === 'device_code' ? 'Starting sign-in...' : 'Redirecting...')
                  : (xboxAuthMode === 'device_code' ? 'Sign in with Xbox (code)' : 'Sign in with Xbox')}
              </button>
            )}
          </div>
        )}

        {/* PlayStation Form */}
        {selectedPlatform === 'playstation' && (
          <div className="space-y-5">
            <p className="text-[13px] leading-relaxed text-ink-muted">
              Connect your PlayStation Network account using an NPSSO token. Your trophy history will be synced automatically.
            </p>

            <div>
              <label htmlFor="npsso-token" className="field-label">NPSSO Token</label>
              <div className="relative">
                <input
                  id="npsso-token"
                  type={showNpssoToken ? 'text' : 'password'}
                  value={npssoToken}
                  onChange={(e) => setNpssoToken(e.target.value)}
                  className="field !pr-12 font-mono text-[13px]"
                  placeholder="Paste your NPSSO token here"
                />
                <button
                  type="button"
                  onClick={() => setShowNpssoToken(!showNpssoToken)}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-ink-subtle transition hover:bg-white/[0.06] hover:text-ink"
                  aria-label={showNpssoToken ? 'Hide NPSSO Token' : 'Show NPSSO Token'}
                >
                  {showNpssoToken ? <EyeOffIcon className="h-[18px] w-[18px]" /> : <EyeIcon className="h-[18px] w-[18px]" />}
                </button>
              </div>
            </div>

            <div className="notice">
              <div className="min-w-0 space-y-2">
                <p className="font-semibold text-ink">How to get your NPSSO token:</p>
                <ol className="list-inside list-decimal space-y-1.5">
                  <li>Sign in to <a href="https://store.playstation.com" target="_blank" rel="noopener noreferrer" className="font-medium text-page-accent hover:underline">store.playstation.com</a></li>
                  <li>Visit <a href="https://ca.account.sony.com/api/v1/ssocookie" target="_blank" rel="noopener noreferrer" className="font-medium text-page-accent hover:underline">ca.account.sony.com/api/v1/ssocookie</a></li>
                  <li>Copy the <code className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[11px] text-ink">npsso</code> value from the JSON response</li>
                </ol>
                <p className="pt-1 text-[11px] leading-relaxed text-ink-subtle">
                  The NPSSO token expires in ~24 hours but will be exchanged for a longer-lived OAuth token (~60 days) during setup.
                  The NPSSO itself is discarded and never sent to a cpak-operated server.
                </p>
                <div className="space-y-2 border-t border-white/[0.06] pt-3">
                  <p className="text-[11px] leading-relaxed text-ink-subtle">
                    Optional: copy the helper bookmarklet, save it as a browser bookmark, and click it while on a
                    PlayStation page. It only reads the NPSSO value in your browser and does not send it anywhere.
                  </p>
                  <button
                    type="button"
                    onClick={copyNpssoHelper}
                    className="btn btn-secondary w-full text-xs"
                  >
                    {npssoHelperCopied ? 'Helper copied to clipboard' : 'Copy NPSSO helper bookmarklet'}
                  </button>
                </div>
              </div>
            </div>

            <div className="notice notice-warning">
              <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <h3 className="mb-1.5 text-[13px] font-semibold text-ink">Privacy Settings</h3>
                <p className="text-xs leading-relaxed">
                  Your PSN trophies must be set to <strong className="text-ink">Public</strong> or <strong className="text-ink">Friends</strong> visibility.
                  Go to <strong className="text-ink">PlayStation App → Profile → Privacy Settings → Trophies</strong> to check.
                </p>
              </div>
            </div>

            {error && <div role="alert" className="notice notice-danger">{error}</div>}

            <button
              onClick={handlePlayStationSetup}
              disabled={loading || !npssoToken.trim()}
              className="btn btn-primary btn-lg w-full"
            >
              {loading ? 'Connecting...' : 'Connect PlayStation Account'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

export default function SetupPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-5xl"><div className="h-8 w-40 animate-pulse rounded-lg bg-white/[0.05]" /><div className="mt-5 h-24 animate-pulse rounded-2xl bg-white/[0.04]" /><div className="mt-5 h-80 animate-pulse rounded-2xl bg-white/[0.03]" /></div>}>
      <SetupPageContent />
    </Suspense>
  );
}

