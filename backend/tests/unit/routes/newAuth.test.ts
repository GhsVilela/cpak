import { beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';

const {
  buildSteamLoginUrlMock,
  validateSteamAssertionMock,
  getSettingMock,
  requestDeviceCodeMock,
} = vi.hoisted(() => ({
  buildSteamLoginUrlMock: vi.fn(),
  validateSteamAssertionMock: vi.fn(),
  getSettingMock: vi.fn(),
  requestDeviceCodeMock: vi.fn(),
}));

vi.mock('../../../src/services/steamOpenId.js', () => ({
  buildSteamLoginUrl: buildSteamLoginUrlMock,
  validateSteamAssertion: validateSteamAssertionMock,
}));

vi.mock('../../../src/services/xboxDeviceCode.js', () => ({
  requestDeviceCode: requestDeviceCodeMock,
  pollDeviceCode: vi.fn(),
}));

vi.mock('../../../src/services/configService.js', () => ({
  configService: { getSetting: getSettingMock },
}));

vi.mock('../../../src/services/syncService.js', () => ({
  syncService: { syncProfile: vi.fn() },
}));

import { steamAuthRoutes, xboxAuthRoutes } from '../../../src/api/routes/auth.js';

describe('Steam and Xbox device auth routes', () => {
  let app: ReturnType<typeof Fastify>;

  beforeEach(async () => {
    vi.clearAllMocks();
    getSettingMock.mockResolvedValue(undefined);
    buildSteamLoginUrlMock.mockReturnValue('https://steamcommunity.com/openid/login?mock=1');

    app = Fastify({ logger: false });
    await app.register(steamAuthRoutes, { prefix: '/auth/steam' });
    await app.register(xboxAuthRoutes, { prefix: '/auth/xbox' });
    await app.ready();
  });

  it('starts Steam OpenID and preserves state in the callback URL', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/auth/steam/start?redirectTo=%2Fsetup%3Fplatform%3Dsteam',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().url).toContain('steamcommunity.com');
    const returnTo = new URL(buildSteamLoginUrlMock.mock.calls[0][0] as string);
    expect(returnTo.pathname).toBe('/api/auth/steam/callback');
    expect(returnTo.searchParams.get('state')).toBeTruthy();
    expect(buildSteamLoginUrlMock.mock.calls[0][1]).toMatch(/^https?:\/\/.+/);
  });

  it('redirects back to setup with the SteamID after a valid callback', async () => {
    const startRes = await app.inject({
      method: 'GET',
      url: '/auth/steam/start?redirectTo=%2Fsetup%3Fplatform%3Dsteam',
    });
    expect(startRes.statusCode).toBe(200);

    const returnTo = new URL(buildSteamLoginUrlMock.mock.calls[0][0] as string);
    const state = returnTo.searchParams.get('state');
    validateSteamAssertionMock.mockResolvedValue('76561198000000000');

    const res = await app.inject({
      method: 'GET',
      url: `/auth/steam/callback?state=${state}&openid.mode=id_res`,
    });

    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toContain('steamId=76561198000000000');
    expect(res.headers.location).toContain('steamSignedIn=1');
  });

  it('returns the completed Steam result from the status endpoint', async () => {
    const startRes = await app.inject({
      method: 'GET',
      url: '/auth/steam/start?redirectTo=%2Fsetup%3Fplatform%3Dsteam',
    });
    expect(startRes.statusCode).toBe(200);

    const returnTo = new URL(buildSteamLoginUrlMock.mock.calls[0][0] as string);
    const state = returnTo.searchParams.get('state');
    validateSteamAssertionMock.mockResolvedValue('76561198000000000');

    await app.inject({
      method: 'GET',
      url: `/auth/steam/callback?state=${state}&openid.mode=id_res`,
    });

    const status = await app.inject({
      method: 'GET',
      url: `/auth/steam/status?state=${state}`,
    });

    expect(status.statusCode).toBe(200);
    expect(status.json()).toMatchObject({
      status: 'complete',
      steamId: '76561198000000000',
    });
  });

  it('reports an expired Xbox status for an unknown state', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/auth/xbox/status?state=missing',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('expired');
  });

  it('rejects a callback with an unknown state', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/auth/steam/callback?state=unknown&openid.mode=id_res',
    });

    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toContain('steamError=');
  });

  it('starts an Xbox device flow using only the client ID', async () => {
    getSettingMock.mockResolvedValue('xbox-client-id');
    requestDeviceCodeMock.mockResolvedValue({
      flowId: 'flow-1',
      userCode: 'ABCD-1234',
      verificationUri: 'https://microsoft.com/devicelogin',
      expiresIn: 900,
      interval: 5,
    });

    const res = await app.inject({ method: 'POST', url: '/auth/xbox/device/start' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      flowId: 'flow-1',
      userCode: 'ABCD-1234',
    });
    expect(requestDeviceCodeMock).toHaveBeenCalledWith('xbox-client-id');
  });

  it('returns 400 when starting Xbox device flow without a client ID', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/xbox/device/start' });

    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain('Client ID');
  });
});
