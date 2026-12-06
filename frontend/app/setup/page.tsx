'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { apiClient } from '../../services/apiClient';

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
        setError('Xbox is not configured. Add a Client ID in Settings → Xbox OAuth Settings.');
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

  const platforms: { id: Platform; label: string; color: string; icon: string }[] = [
    { id: 'steam', label: 'Steam', color: 'var(--steam-accent)', icon: '🎮' },
    { id: 'xbox', label: 'Xbox', color: 'var(--xbox-accent)', icon: '🎯' },
    { id: 'playstation', label: 'PlayStation', color: '#003791', icon: '🕹️' },
  ];

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-3xl font-bold mb-8">Add Account</h1>

      {/* Platform Cards */}
      <div className="flex gap-4 mb-8">
        {platforms.map((platform) => (
          <button
            key={platform.id}
            onClick={() => { setSelectedPlatform(platform.id); setError(''); router.replace(`/setup?platform=${platform.id}`); }}
            className={`flex-1 py-4 px-3 rounded-lg border-2 text-center font-semibold transition ${
              selectedPlatform === platform.id
                ? 'border-current opacity-100'
                : 'border-gray-700 opacity-60 hover:opacity-80'
            }`}
            style={
              selectedPlatform === platform.id
                ? { borderColor: platform.color, color: platform.color }
                : {}
            }
            aria-label={platform.label}
          >
            <div className="text-2xl mb-1">{platform.icon}</div>
            <div>{platform.label}</div>
          </button>
        ))}
      </div>

      {/* Platform-specific content */}
      <div className="space-y-6">

        {/* Steam Form */}
        {selectedPlatform === 'steam' && (
          <div>
            <h2 className="text-xl font-semibold mb-4">Steam Configuration</h2>
            <div className="space-y-4">
              <div className="bg-gray-800 border border-gray-700 rounded p-4 space-y-3">
                <p className="text-sm text-gray-300">
                  Sign in through Steam to fill in your Steam ID automatically. cpak talks to Steam directly;
                  no account data is sent to a cpak server.
                </p>
                <button
                  type="button"
                  onClick={handleSteamSignIn}
                  disabled={steamAuthLoading}
                  className="w-full bg-[#1b2838] hover:bg-[#2a475e] border border-[var(--steam-accent)]/50 text-white font-semibold px-6 py-3 rounded disabled:opacity-50 disabled:cursor-not-allowed transition"
                >
                  {pendingAuth?.provider === 'steam'
                    ? 'Waiting for Steam sign-in...'
                    : steamAuthLoading
                      ? 'Starting Steam sign-in...'
                      : 'Sign in through Steam'}
                </button>

                {pendingAuth?.provider === 'steam' && (
                  <div className="border-t border-gray-700 pt-3 space-y-2">
                    <p className="text-xs text-gray-400">
                      Complete the sign-in in the browser tab we opened. This window will update automatically.
                    </p>
                    <a
                      href={pendingAuth.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-center text-xs text-[var(--steam-accent)] hover:underline"
                    >
                      Open Steam again
                    </a>
                    <button
                      type="button"
                      onClick={cancelPendingAuth}
                      className="w-full border border-gray-600 hover:border-gray-400 text-gray-300 px-4 py-2 rounded text-sm transition"
                    >
                      Cancel sign-in
                    </button>
                  </div>
                )}

                <p className="text-xs text-gray-500">
                  Steam sign-in only provides your Steam ID. A Steam Web API key is still needed for achievements.
                </p>
              </div>

              {steamSignedIn && (
                <div className="bg-green-900/20 border border-green-600/50 text-green-300 px-4 py-2 rounded text-sm">
                  Steam sign-in successful. Your Steam ID has been filled in below.
                </div>
              )}
              {steamAuthError && (
                <div className="bg-red-900/20 border border-red-500 text-red-400 px-4 py-2 rounded text-sm">
                  {steamAuthError}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium mb-2">Steam ID</label>
                <input
                  type="text"
                  value={steamId}
                  onChange={(e) => setSteamId(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded focus:outline-none focus:border-[var(--steam-accent)]"
                  placeholder="Enter your Steam ID (64-bit)"
                />
                <p className="text-xs text-gray-400 mt-1">
                  Filled automatically after Steam sign-in. You can also find it at{' '}
                  <a
                    href="https://steamid.io/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--steam-accent)] hover:underline"
                  >
                    steamid.io
                  </a>
                  .
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Steam API Key</label>
                <div className="relative">
                  <input
                    type={showSteamApiKey ? "text" : "password"}
                    value={steamApiKey}
                    onChange={(e) => setSteamApiKey(e.target.value)}
                    className="w-full px-3 py-2 pr-10 bg-gray-800 border border-gray-700 rounded focus:outline-none focus:border-[var(--steam-accent)]"
                    placeholder="Enter your Steam API key"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSteamApiKey(!showSteamApiKey)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200"
                    aria-label={showSteamApiKey ? "Hide API Key" : "Show API Key"}
                  >
                    {showSteamApiKey ? (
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
                </div>
                <p className="text-xs text-gray-400 mt-1">
                  Get your API key from{' '}
                  <a
                    href="https://steamcommunity.com/dev/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--steam-accent)] hover:underline"
                  >
                    steamcommunity.com/dev/apikey
                  </a>
                </p>
              </div>

              <div className="bg-yellow-900/20 border border-yellow-700/50 rounded p-4">
                <h3 className="text-sm font-semibold text-yellow-400 mb-2">⚠️ Important: Sync Details</h3>
                <p className="text-xs text-gray-300 mb-2">
                  Your Steam profile must be set to <strong>Public</strong> for achievement syncing to work properly.
                </p>
                <p className="text-xs text-gray-400 mb-2">
                  If you experience sync issues or some games don't appear after syncing, verify if your profile is set to
                  Public. Steam may not return free-to-play games when profiles are set to Private or Friends Only.
                </p>
                <p className="text-xs text-gray-400 mb-2">
                  Go to{' '}
                  <a
                    href="https://steamcommunity.com/my/edit/settings"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--steam-accent)] hover:underline"
                  >
                    Privacy Settings
                  </a>{' '}
                  and set both <strong>"My profile"</strong> and <strong>"Game details"</strong> to Public.
                </p>
                <p className="text-xs text-gray-400">
                  Some unlocked achievements may not be synced due to <strong>revoked licenses</strong> from a <strong>refunded</strong> game, a
                  <strong> limited-time free-to-play</strong> campaign, or no longer being part of a <strong>family sharing</strong> group.
                </p>
              </div>

              {error && (
                <div className="bg-red-900/20 border border-red-500 text-red-400 px-4 py-2 rounded">
                  {error}
                </div>
              )}

              <button
                onClick={handleSteamSetup}
                disabled={loading}
                className="w-full bg-[var(--steam-accent)] hover:bg-[var(--steam-accent)]/80 text-gray-900 font-semibold px-6 py-3 rounded disabled:opacity-50 disabled:cursor-not-allowed transition"
              >
                {loading ? 'Setting up...' : 'Setup Steam Profile'}
              </button>
            </div>
          </div>
        )}

        {/* Xbox Form */}
        {selectedPlatform === 'xbox' && (
          <div>
            <h2 className="text-xl font-semibold mb-4 text-[var(--xbox-accent)]">Xbox Sign In</h2>
            <div className="space-y-4">
              <p className="text-gray-300">
                Sign in with your Microsoft account to connect your Xbox profile. Your Xbox achievement history
                will be synced automatically.
              </p>

              <div className="bg-gray-800 border border-gray-700 rounded p-4 text-sm text-gray-400 space-y-2">
                <p>
                  <strong className="text-gray-200">Before you connect:</strong>{' '}
                  {xboxAuthMode === 'device_code'
                    ? 'device-code sign-in only needs an Entra public-client ID. No client secret or redirect URI is required.'
                    : 'the redirect flow requires an Entra app registration.'}
                </p>
                <p>
                  Configure this in{' '}
                  <a href="/settings" className="text-[var(--xbox-accent)] hover:underline">
                    Settings → Xbox OAuth Settings
                  </a>
                  . A Client ID is always required; the secret and redirect URI are only used for the older
                  redirect flow.
                </p>
              </div>

              {/* First sync performance notice */}
              <div className="bg-yellow-900/20 border border-yellow-700/50 rounded p-4">
                <h3 className="text-sm font-semibold text-yellow-400 mb-2">⚠️ Important: First Sync Duration</h3>
                <p className="text-xs text-gray-300 mb-2">
                  Achievement icons for <strong>modern Xbox titles</strong> (Xbox One and later) are served as
                  high-resolution images (1080p or higher, typically 5–10 MB each). During the{' '}
                  <strong>first sync</strong>, cpak downloads every icon and automatically crops and resizes it
                  for local storage, this can take a while depending on your internet connection and how many
                  games you have.
                </p>
                <p className="text-xs text-gray-400">
                  Subsequent syncs skip any icons that are already stored locally, so only new achievements
                  will be downloaded.
                </p>
              </div>

              {error && (
                <div className="bg-red-900/20 border border-red-500 text-red-400 px-4 py-2 rounded">
                  {error}
                </div>
              )}

              {xboxConfigLoaded && xboxAuthMode === 'none' && (
                <div className="bg-yellow-900/20 border border-yellow-600/40 rounded px-4 py-3 text-yellow-300 text-sm">
                  Xbox is not configured. Please go to{' '}
                  <a href="/settings" className="underline hover:text-yellow-100">Settings → Xbox OAuth Settings</a>{' '}
                  and enter a <strong>Client ID</strong> before signing in.
                </div>
              )}

              {xboxDevice && (
                <div className="bg-gray-800 border border-[var(--xbox-accent)]/50 rounded p-5 space-y-3">
                  <p className="text-sm text-gray-300">
                    Enter this code at{' '}
                    <a
                      href={xboxDevice.verificationUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--xbox-accent)] hover:underline"
                    >
                      {xboxDevice.verificationUri.replace(/^https?:\/\//, '')}
                    </a>
                    {' '}using your Microsoft account:
                  </p>
                  <div className="text-center text-3xl font-mono font-bold tracking-[0.25em] text-white">
                    {xboxDevice.userCode}
                  </div>
                  <p className="text-xs text-center text-gray-400">{xboxStatus}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setXboxDevice(null);
                      setXboxStatus('');
                    }}
                    className="w-full border border-gray-600 hover:border-gray-400 text-gray-300 px-4 py-2 rounded text-sm transition"
                  >
                    Cancel sign-in
                  </button>
                </div>
              )}

              {pendingAuth?.provider === 'xbox' && (
                <div className="bg-gray-800 border border-[var(--xbox-accent)]/50 rounded p-4 space-y-2">
                  <p className="text-sm text-gray-300">
                    Complete the sign-in in the browser tab we opened. This window will update automatically.
                  </p>
                  <a
                    href={pendingAuth.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-center text-xs text-[var(--xbox-accent)] hover:underline"
                  >
                    Open Microsoft sign-in again
                  </a>
                  <button
                    type="button"
                    onClick={cancelPendingAuth}
                    className="w-full border border-gray-600 hover:border-gray-400 text-gray-300 px-4 py-2 rounded text-sm transition"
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
                  className="w-full bg-[var(--xbox-accent)] hover:opacity-90 text-white font-semibold px-6 py-3 rounded disabled:opacity-50 disabled:cursor-not-allowed transition flex items-center justify-center gap-2"
                >
                  {loading
                    ? (xboxAuthMode === 'device_code' ? 'Starting sign-in...' : 'Redirecting...')
                    : (xboxAuthMode === 'device_code' ? 'Sign in with Xbox (code)' : 'Sign in with Xbox')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* PlayStation Form */}
        {selectedPlatform === 'playstation' && (
          <div>
            <h2 className="text-xl font-semibold mb-4 text-[var(--playstation-accent)]">PlayStation Sign In</h2>
            <div className="space-y-4">
              <p className="text-gray-300">
                Connect your PlayStation Network account using an NPSSO token. Your trophy history will be
                synced automatically.
              </p>

              <div>
                <label className="block text-sm font-medium mb-2">NPSSO Token</label>
                <div className="relative">
                  <input
                    type={showNpssoToken ? "text" : "password"}
                    value={npssoToken}
                    onChange={(e) => setNpssoToken(e.target.value)}
                    className="w-full px-3 py-2 pr-10 bg-gray-800 border border-gray-700 rounded focus:outline-none focus:border-[var(--playstation-accent)] font-mono text-sm"
                    placeholder="Paste your NPSSO token here"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNpssoToken(!showNpssoToken)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200"
                    aria-label={showNpssoToken ? "Hide NPSSO Token" : "Show NPSSO Token"}
                  >
                    {showNpssoToken ? (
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
                </div>
              </div>

              <div className="bg-gray-800 border border-gray-700 rounded p-4 text-sm text-gray-400 space-y-3">
                <p className="font-semibold text-gray-200">How to get your NPSSO token:</p>
                <div className="grid sm:grid-cols-2 gap-2">
                  <a
                    href="https://store.playstation.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-center border border-gray-600 hover:border-[var(--playstation-accent)] rounded px-3 py-2 text-[var(--playstation-accent)] transition"
                  >
                    1. Sign in to PlayStation
                  </a>
                  <a
                    href="https://ca.account.sony.com/api/v1/ssocookie"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-center border border-gray-600 hover:border-[var(--playstation-accent)] rounded px-3 py-2 text-[var(--playstation-accent)] transition"
                  >
                    2. Open NPSSO page
                  </a>
                </div>
                <ol className="list-decimal list-inside space-y-1">
                  <li>Sign in to PlayStation in the same browser.</li>
                  <li>Open the NPSSO page and copy the <code className="bg-gray-700 px-1 rounded">npsso</code> value from the JSON response.</li>
                  <li>Paste it below and connect.</li>
                </ol>
                <div className="border-t border-gray-700 pt-3 space-y-2">
                  <p className="text-xs text-gray-500">
                    Optional: copy the helper bookmarklet, save it as a browser bookmark, and click it while on a
                    PlayStation page. It only reads the NPSSO value in your browser and does not send it anywhere.
                  </p>
                  <button
                    type="button"
                    onClick={copyNpssoHelper}
                    className="w-full border border-gray-600 hover:border-[var(--playstation-accent)] text-gray-300 hover:text-white px-3 py-2 rounded text-sm transition"
                  >
                    {npssoHelperCopied ? 'Helper copied to clipboard' : 'Copy NPSSO helper bookmarklet'}
                  </button>
                </div>
                <p className="text-xs text-gray-500">
                  The NPSSO token expires in ~24 hours, but cpak exchanges it for a longer-lived OAuth token (~60 days)
                  during setup. The NPSSO itself is discarded and never sent to a cpak-operated server.
                </p>
              </div>

              <div className="bg-yellow-900/20 border border-yellow-700/50 rounded p-4">
                <h3 className="text-sm font-semibold text-yellow-400 mb-2">⚠️ Privacy Settings</h3>
                <p className="text-xs text-gray-300">
                  Your PSN trophies must be set to <strong>Public</strong> or <strong>Friends</strong> visibility.
                  Go to <strong>PlayStation App → Profile → Privacy Settings → Trophies</strong> to check.
                </p>
              </div>

              {error && (
                <div className="bg-red-900/20 border border-red-500 text-red-400 px-4 py-2 rounded">
                  {error}
                </div>
              )}

              <button
                onClick={handlePlayStationSetup}
                disabled={loading || !npssoToken.trim()}
                className="w-full bg-[var(--playstation-accent)] hover:opacity-90 text-white font-semibold px-6 py-3 rounded disabled:opacity-50 disabled:cursor-not-allowed transition"
              >
                {loading ? 'Connecting...' : 'Connect PlayStation Account'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function SetupPage() {
  return (
    <Suspense fallback={<div className="animate-pulse text-gray-500">Loading...</div>}>
      <SetupPageContent />
    </Suspense>
  );
}

