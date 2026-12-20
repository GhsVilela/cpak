import crypto from 'crypto';
import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { XboxTokenBundle } from '../../services/adapters/xbox.js';
import type { SteamAssertionQuery } from '../../services/steamOpenId.js';
import { configService } from '../../services/configService.js';
import { logger } from '../../utils/logger.js';

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

const refreshBodySchema = z.object({
  profileId: z.string().min(1, 'profileId is required'),
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const STATE_TTL_MS = 10 * 60 * 1000;

type AuthState = {
  redirectTo: string;
  expiresAt: number;
  status: 'pending' | 'complete' | 'error';
  steamId?: string;
  profileId?: string;
  error?: string;
};

const steamStates = new Map<string, AuthState>();
const xboxStates = new Map<string, AuthState>();

function pruneStates(states: Map<string, AuthState>): void {
  const now = Date.now();
  for (const [key, value] of states) {
    if (value.expiresAt <= now) states.delete(key);
  }
}

/**
 * Parse and validate the state parameter.
 * Returns { redirectTo, csrf } or throws.
 */
function parseState(state: string): { redirectTo: string; csrf: string } {
  try {
    const decoded = Buffer.from(state, 'base64').toString('utf-8');
    const parsed = JSON.parse(decoded);
    return {
      redirectTo: safeRedirectTo(parsed.redirectTo, '/setup'),
      csrf: parsed.csrf || '',
    };
  } catch {
    return { redirectTo: '/setup', csrf: '' };
  }
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function getRequestOrigin(req: FastifyRequest): string {
  const forwardedProto = firstHeader(req.headers['x-forwarded-proto']);
  const proto = forwardedProto?.split(',')[0]?.trim() || req.protocol || 'http';
  const forwardedHost = firstHeader(req.headers['x-forwarded-host']);
  const host = forwardedHost?.split(',')[0]?.trim() || req.headers.host;

  if (!host) {
    throw new Error('Unable to determine request host');
  }

  return `${proto}://${host}`;
}

function safeRedirectTo(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')
    ? value
    : fallback;
}

function appendQuery(path: string, params: Record<string, string>): string {
  const query = Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
  const separator = path.includes('?') ? '&' : '?';
  return `${path}${separator}${query}`;
}

/**
 * Fetch required Xbox OAuth settings for the authorization-code flow.
 * Returns null if any required setting is missing.
 */
async function getXboxOAuthSettings(): Promise<{
  clientId: string;
  clientSecret: string;
  redirectUri: string;
} | null> {
  const [clientId, clientSecret, redirectUri] = await Promise.all([
    configService.getSetting('xbox_client_id'),
    configService.getSetting('xbox_client_secret'),
    configService.getSetting('xbox_redirect_uri'),
  ]);

  if (!clientId || !clientSecret || !redirectUri) {
    return null;
  }

  return { clientId, clientSecret, redirectUri };
}

async function getXboxRefreshSettings(): Promise<{
  clientId: string;
  clientSecret?: string;
  redirectUri?: string;
} | null> {
  const [clientId, clientSecret, redirectUri] = await Promise.all([
    configService.getSetting('xbox_client_id'),
    configService.getSetting('xbox_client_secret'),
    configService.getSetting('xbox_redirect_uri'),
  ]);

  if (!clientId) {
    return null;
  }

  return {
    clientId,
    clientSecret: clientSecret || undefined,
    redirectUri: redirectUri || undefined,
  };
}

async function getXboxReauthUrl(settings: {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
} | null): Promise<string | null> {
  if (!settings?.clientId || !settings.clientSecret || !settings.redirectUri) {
    return null;
  }
  const { createXboxAdapter } = await import('../../services/adapters/xbox.js');
  return createXboxAdapter().getAuthorizeUrl(settings.clientId, settings.redirectUri);
}

/**
 * Create or update the local Xbox profile from a completed token bundle.
 * Used by both the authorization-code callback and the device-code poller.
 */
async function upsertXboxProfile(tokenBundle: XboxTokenBundle): Promise<{ profileId: string }> {
  const [{ createXboxAdapter }, { Profile }, { syncService }] = await Promise.all([
    import('../../services/adapters/xbox.js'),
    import('../../models/profile.js'),
    import('../../services/syncService.js'),
  ]);
  const adapter = createXboxAdapter();
  const xboxProfile = await adapter.getXboxProfile(
    tokenBundle.xuid,
    tokenBundle.xstsToken,
    tokenBundle.userHash,
  );

  const credentials = {
    refreshToken: tokenBundle.refreshToken || undefined,
    accessToken: tokenBundle.xstsToken, // Store XSTS token as accessToken
    tokenType: 'xbox',
    expiresAt: tokenBundle.expiresAt,
    scopes: ['XboxLive.signin', 'XboxLive.offline_access'],
  };

  let profile = await Profile.findOne({ platform: 'xbox', profileId: xboxProfile.xuid });
  let isNewProfile = false;

  if (profile) {
    profile.displayName = xboxProfile.gamertag;
    profile.credentials = { ...profile.credentials, ...credentials };
    profile.markModified('credentials');
    await profile.save();
    logger.info({ profileId: xboxProfile.xuid, gamertag: xboxProfile.gamertag }, 'Updated existing Xbox profile');
  } else {
    profile = new Profile({
      platform: 'xbox',
      profileId: xboxProfile.xuid,
      displayName: xboxProfile.gamertag,
      credentials,
    });
    await profile.save();
    isNewProfile = true;
    logger.info({ profileId: xboxProfile.xuid, gamertag: xboxProfile.gamertag }, 'Created new Xbox profile');
  }

  if (isNewProfile) {
    syncService.syncProfile(profile).catch((err) => {
      logger.warn({ err, profileId: xboxProfile.xuid }, 'Auto-sync after new Xbox profile add failed');
    });
  }

  return { profileId: String(profile._id) };
}

// ---------------------------------------------------------------------------
// Steam OpenID Authentication Routes
// Registered at /api/auth/steam/ by routes/index.ts
// ---------------------------------------------------------------------------

export async function steamAuthRoutes(fastify: FastifyInstance) {
  /**
   * GET /api/auth/steam/start
   * Returns a Steam OpenID login URL. This only authenticates the user and
   * returns their SteamID64; a Steam Web API key is still required for sync.
   */
  fastify.get('/start', async (
    req: FastifyRequest<{ Querystring: { redirectTo?: string } }>,
    reply: FastifyReply,
  ) => {
    const redirectTo = safeRedirectTo(req.query.redirectTo, '/setup?platform=steam');
    const origin = getRequestOrigin(req);
    const callbackUrl = new URL('/api/auth/steam/callback', origin).toString();
    const state = crypto.randomBytes(24).toString('hex');

    const now = Date.now();
    pruneStates(steamStates);
    steamStates.set(state, {
      redirectTo,
      expiresAt: now + STATE_TTL_MS,
      status: 'pending',
    });

    const { buildSteamLoginUrl } = await import('../../services/steamOpenId.js');
    const returnTo = `${callbackUrl}?state=${encodeURIComponent(state)}`;
    return reply.send({ url: buildSteamLoginUrl(returnTo, origin), state });
  });

  /**
   * GET /api/auth/steam/callback
   * Steam redirects here after the user approves the OpenID request.
   * The assertion is validated with Steam before the SteamID is accepted.
   */
  fastify.get('/callback', async (
    req: FastifyRequest<{ Querystring: SteamAssertionQuery & { state?: string } }>,
    reply: FastifyReply,
  ) => {
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const stateEntry = steamStates.get(state);
    const redirectTo = stateEntry?.redirectTo ?? '/setup?platform=steam';

    if (!stateEntry || stateEntry.expiresAt < Date.now()) {
      if (state) steamStates.delete(state);
      return reply.redirect(
        appendQuery(redirectTo, { steamError: 'Steam sign-in expired. Please try again.' }),
        302,
      );
    }

    stateEntry.expiresAt = Date.now() + 5 * 60 * 1000;

    if (req.query['openid.mode'] === 'cancel') {
      stateEntry.status = 'error';
      stateEntry.error = 'Steam sign-in was cancelled.';
      return reply.redirect(
        appendQuery(redirectTo, { steamError: stateEntry.error }),
        302,
      );
    }

    try {
      const { validateSteamAssertion } = await import('../../services/steamOpenId.js');
      const steamId = await validateSteamAssertion(req.query);
      if (!steamId) {
        stateEntry.status = 'error';
        stateEntry.error = 'Steam could not verify the sign-in response.';
        return reply.redirect(
          appendQuery(redirectTo, { steamError: stateEntry.error }),
          302,
        );
      }

      stateEntry.status = 'complete';
      stateEntry.steamId = steamId;
      return reply.redirect(
        appendQuery(redirectTo, { steamId, steamSignedIn: '1' }),
        302,
      );
    } catch (err) {
      logger.warn({ error: err }, 'Steam OpenID validation failed');
      stateEntry.status = 'error';
      stateEntry.error = 'Steam sign-in failed. Please try again.';
      return reply.redirect(
        appendQuery(redirectTo, { steamError: stateEntry.error }),
        302,
      );
    }
  });

  /**
   * GET /api/auth/steam/status?state=...
   * Polled by the setup page after opening Steam in the system browser.
   */
  fastify.get('/status', async (
    req: FastifyRequest<{ Querystring: { state?: string } }>,
    reply: FastifyReply,
  ) => {
    const state = req.query.state;
    if (!state) {
      return reply.status(400).send({ status: 'error', error: 'state is required' });
    }

    const entry = steamStates.get(state);
    if (!entry || entry.expiresAt < Date.now()) {
      steamStates.delete(state);
      return reply.send({ status: 'expired', error: 'Steam sign-in expired. Please try again.' });
    }

    return reply.send({
      status: entry.status,
      ...(entry.steamId ? { steamId: entry.steamId } : {}),
      ...(entry.error ? { error: entry.error } : {}),
    });
  });
}

// ---------------------------------------------------------------------------
// Xbox OAuth Authentication Routes
// Registered at /api/auth/xbox/ by routes/index.ts
// ---------------------------------------------------------------------------

export async function xboxAuthRoutes(fastify: FastifyInstance) {
  /**
   * GET /api/auth/xbox/url
   * Returns the Microsoft OAuth authorization URL (authorization-code flow).
   */
  fastify.get('/url', async (
    req: FastifyRequest<{ Querystring: { redirectTo?: string } }>,
    reply: FastifyReply,
  ) => {
    const settings = await getXboxOAuthSettings();
    if (!settings) {
      return reply.status(400).send({
        error: 'Xbox OAuth not configured. Please set xbox_client_id, xbox_client_secret and xbox_redirect_uri in Settings.',
      });
    }

    const redirectTo = safeRedirectTo(req.query.redirectTo, '/setup');
    const state = crypto.randomBytes(24).toString('hex');
    const now = Date.now();
    pruneStates(xboxStates);
    xboxStates.set(state, {
      redirectTo,
      expiresAt: now + STATE_TTL_MS,
      status: 'pending',
    });

    const { createXboxAdapter } = await import('../../services/adapters/xbox.js');
    const adapter = createXboxAdapter();
    const url = adapter.getAuthorizeUrl(settings.clientId, settings.redirectUri, state);

    return reply.send({ url, state });
  });

  /**
   * POST /api/auth/xbox/device/start
   * Start a public-client device-code flow. Only xbox_client_id is required;
   * no client secret or redirect URI is used.
   */
  fastify.post('/device/start', async (_req: FastifyRequest, reply: FastifyReply) => {
    const clientId = await configService.getSetting('xbox_client_id');
    if (!clientId) {
      return reply.status(400).send({
        error: 'Xbox Client ID not configured. Add it in Settings → Xbox OAuth Settings.',
      });
    }

    try {
      const { requestDeviceCode } = await import('../../services/xboxDeviceCode.js');
      const flow = await requestDeviceCode(clientId);
      return reply.send(flow);
    } catch (err) {
      logger.error({ error: err }, 'Failed to start Xbox device-code flow');
      return reply.status(502).send({
        error: 'Could not start Xbox sign-in. Check the Client ID and try again.',
      });
    }
  });

  /**
   * GET /api/auth/xbox/device/poll?flowId=...
   * Poll Microsoft for device-code approval, then create/update the profile.
   */
  fastify.get('/device/poll', async (
    req: FastifyRequest<{ Querystring: { flowId?: string } }>,
    reply: FastifyReply,
  ) => {
    const flowId = req.query.flowId;
    if (!flowId) {
      return reply.status(400).send({ status: 'error', error: 'flowId is required' });
    }

    try {
      const [{ pollDeviceCode }, { createXboxAdapter }] = await Promise.all([
        import('../../services/xboxDeviceCode.js'),
        import('../../services/adapters/xbox.js'),
      ]);
      const result = await pollDeviceCode(flowId);
      if (result.status !== 'complete') {
        return reply.send(result);
      }

      const adapter = createXboxAdapter();
      const tokenBundle = await adapter.exchangeAccessTokenForBundle(
        result.accessToken,
        result.refreshToken,
      );
      const { profileId } = await upsertXboxProfile(tokenBundle);
      return reply.send({ status: 'complete', profileId });
    } catch (err) {
      logger.error({ error: err }, 'Xbox device-code sign-in failed');
      return reply.status(500).send({
        status: 'error',
        error: 'Xbox sign-in completed, but the profile could not be created. Please try again.',
      });
    }
  });

  /**
   * GET /api/auth/xbox/callback
   * Microsoft redirects here after user authentication (authorization-code flow).
   */
  fastify.get('/callback', async (
    req: FastifyRequest<{
      Querystring: {
        code?: string;
        state?: string;
        error?: string;
        error_description?: string;
      };
    }>,
    reply: FastifyReply,
  ) => {
    const { code, state, error, error_description } = req.query;
    const stateEntry = state ? xboxStates.get(state) : undefined;
    const legacyState = parseState(state || '');
    const redirectTo = stateEntry?.redirectTo ?? legacyState.redirectTo;

    if (stateEntry) {
      stateEntry.expiresAt = Date.now() + 5 * 60 * 1000;
    }

    const fail = (message: string) => {
      if (stateEntry) {
        stateEntry.status = 'error';
        stateEntry.error = message;
      }
      return reply.redirect(
        appendQuery(redirectTo, { error: 'xbox_auth_failed', message }),
        302,
      );
    };

    if (error) {
      logger.warn({ error, error_description }, 'Xbox OAuth callback received error');
      return fail(error_description || error);
    }

    if (!code) {
      return fail('No authorization code received');
    }

    try {
      const settings = await getXboxOAuthSettings();
      if (!settings) {
        return fail('Xbox OAuth not configured');
      }

      const { createXboxAdapter } = await import('../../services/adapters/xbox.js');
      const adapter = createXboxAdapter();
      const tokenBundle = await adapter.exchangeCodeForTokens(
        code,
        settings.clientId,
        settings.clientSecret,
        settings.redirectUri,
      );
      const { profileId } = await upsertXboxProfile(tokenBundle);

      if (stateEntry) {
        stateEntry.status = 'complete';
        stateEntry.profileId = profileId;
      }

      return reply.redirect(
        appendQuery(redirectTo, { profileId, success: 'true' }),
        302,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Authentication failed';
      logger.error({ error: err }, 'Xbox OAuth callback failed');
      return fail(message);
    }
  });

  /**
   * GET /api/auth/xbox/status?state=...
   * Polled by the setup page after opening Microsoft in the system browser.
   */
  fastify.get('/status', async (
    req: FastifyRequest<{ Querystring: { state?: string } }>,
    reply: FastifyReply,
  ) => {
    const state = req.query.state;
    if (!state) {
      return reply.status(400).send({ status: 'error', error: 'state is required' });
    }

    const entry = xboxStates.get(state);
    if (!entry || entry.expiresAt < Date.now()) {
      xboxStates.delete(state);
      return reply.send({ status: 'expired', error: 'Xbox sign-in expired. Please start again.' });
    }

    return reply.send({
      status: entry.status,
      ...(entry.profileId ? { profileId: entry.profileId } : {}),
      ...(entry.error ? { error: entry.error } : {}),
    });
  });

  /**
   * POST /api/auth/xbox/refresh
   * Manually trigger token refresh for an Xbox profile.
   * Returns 401 with authUrl when authorization-code re-authentication is available.
   */
  fastify.post('/refresh', async (
    req: FastifyRequest,
    reply: FastifyReply,
  ) => {
    let body: z.infer<typeof refreshBodySchema>;
    try {
      body = refreshBodySchema.parse(req.body);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return reply.status(400).send({ error: 'profileId is required', details: err.errors });
      }
      return reply.status(400).send({ error: 'Invalid request body' });
    }

    const { profileId } = body;
    const { Profile } = await import('../../models/profile.js');
    const profile = await Profile.findById(profileId);
    if (!profile) {
      return reply.status(404).send({ error: 'Profile not found' });
    }
    if (profile.platform !== 'xbox') {
      return reply.status(400).send({ error: 'Profile is not an Xbox profile' });
    }

    const settings = await getXboxRefreshSettings();
    const authUrl = await getXboxReauthUrl(settings);

    if (!settings) {
      return reply.status(500).send({ error: 'Xbox OAuth not configured' });
    }

    const creds = profile.getDecryptedCredentials();
    if (!creds.refreshToken) {
      return reply.status(401).send({
        error: 'Xbox re-authentication required',
        ...(authUrl ? { authUrl } : {}),
      });
    }

    try {
      const { createXboxAdapter } = await import('../../services/adapters/xbox.js');
      const adapter = createXboxAdapter();
      const tokenBundle = await adapter.refreshXboxTokens(
        creds.refreshToken,
        settings.clientId,
        settings.clientSecret,
      );

      profile.credentials = {
        ...profile.credentials,
        refreshToken: tokenBundle.refreshToken || creds.refreshToken,
        accessToken: tokenBundle.xstsToken,
        tokenType: 'xbox',
        expiresAt: tokenBundle.expiresAt,
      };
      profile.markModified('credentials');
      await profile.save();

      logger.info({ profileId: profile.profileId }, 'Xbox tokens refreshed successfully');
      return reply.send({ success: true, expiresAt: tokenBundle.expiresAt.toISOString() });
    } catch (err) {
      logger.warn({ error: err, profileId }, 'Xbox token refresh failed — re-auth may be required');
      return reply.status(401).send({
        error: 'Xbox re-authentication required',
        ...(authUrl ? { authUrl } : {}),
      });
    }
  });
}

// ---------------------------------------------------------------------------
// PlayStation Authentication Routes
// Registered at /api/auth/playstation/ by routes/index.ts
// ---------------------------------------------------------------------------

const psnValidateBodySchema = z.object({
  npssoToken: z.string().min(1, 'npssoToken is required'),
});

export async function playstationAuthRoutes(fastify: FastifyInstance) {
  /**
   * POST /api/auth/playstation/validate
   * Validate an NPSSO token without creating a profile.
   * Used by the settings UI to verify the token before submission.
   */
  fastify.post('/validate', async (
    req: FastifyRequest,
    reply: FastifyReply,
  ) => {
    let body: z.infer<typeof psnValidateBodySchema>;
    try {
      body = psnValidateBodySchema.parse(req.body);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return reply.status(400).send({ valid: false, error: 'npssoToken is required' });
      }
      return reply.status(400).send({ valid: false, error: 'Invalid request body' });
    }

    const { npssoToken } = body;
    const { createPlayStationAdapter } = await import('../../services/adapters/playstation.js');
    const adapter = createPlayStationAdapter();

    try {
      const tokens = await adapter.exchangeNpssoForTokens(npssoToken);
      const profile = await adapter.getProfile(tokens.accessToken, 'me');

      logger.info({ onlineId: profile.onlineId }, 'PSN NPSSO token validated successfully');

      return reply.send({
        valid: true,
        accountId: profile.accountId,
        onlineId: profile.onlineId,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Token validation failed';
      logger.warn({ error: message }, 'PSN NPSSO token validation failed');
      return reply.status(400).send({
        valid: false,
        error: 'NPSSO token is invalid or expired. Obtain a new one from https://ca.account.sony.com/api/v1/ssocookie',
      });
    }
  });
}
