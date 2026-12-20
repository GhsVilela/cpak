import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSteamLoginUrl,
  extractSteamId,
  validateSteamAssertion,
} from '../../../src/services/steamOpenId.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('steamOpenId', () => {
  it('builds a Steam OpenID login URL with the callback and realm', () => {
    const url = new URL(buildSteamLoginUrl(
      'http://localhost:8000/api/auth/steam/callback?state=abc',
      'http://localhost:8000',
    ));

    expect(url.origin).toBe('https://steamcommunity.com');
    expect(url.pathname).toBe('/openid/login');
    expect(url.searchParams.get('openid.mode')).toBe('checkid_setup');
    expect(url.searchParams.get('openid.return_to')).toContain('state=abc');
    expect(url.searchParams.get('openid.realm')).toBe('http://localhost:8000');
  });

  it('extracts only 17-digit SteamID64 values from claimed IDs', () => {
    expect(extractSteamId('https://steamcommunity.com/openid/id/76561198000000000')).toBe('76561198000000000');
    expect(extractSteamId('https://steamcommunity.com/openid/id/not-a-steam-id')).toBeNull();
    expect(extractSteamId('https://example.com/openid/id/76561198000000000')).toBeNull();
    expect(extractSteamId(undefined)).toBeNull();
  });

  it('returns the SteamID when Steam confirms the assertion', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => 'ns:http://specs.openid.net/auth/2.0\nis_valid:true\n',
    });
    vi.stubGlobal('fetch', fetchMock);

    const steamId = await validateSteamAssertion({
      'openid.mode': 'id_res',
      'openid.claimed_id': 'https://steamcommunity.com/openid/id/76561198000000000',
      'openid.identity': 'https://steamcommunity.com/openid/id/76561198000000000',
      'openid.sig': 'signature',
      'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle',
    });

    expect(steamId).toBe('76561198000000000');
    const body = String((fetchMock.mock.calls[0][1] as RequestInit).body);
    expect(body).toContain('openid.mode=check_authentication');
  });

  it('rejects assertions Steam does not confirm', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      text: async () => 'is_valid:false\n',
    }));

    const steamId = await validateSteamAssertion({
      'openid.mode': 'id_res',
      'openid.claimed_id': 'https://steamcommunity.com/openid/id/76561198000000000',
    });

    expect(steamId).toBeNull();
  });

  it('rejects non-id_res modes without contacting Steam', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const steamId = await validateSteamAssertion({ 'openid.mode': 'cancel' });

    expect(steamId).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
