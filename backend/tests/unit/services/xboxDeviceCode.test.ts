import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearDeviceCodeFlows,
  pollDeviceCode,
  requestDeviceCode,
} from '../../../src/services/xboxDeviceCode.js';

beforeEach(() => {
  clearDeviceCodeFlows();
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearDeviceCodeFlows();
});

describe('xboxDeviceCode', () => {
  it('starts a device flow and hides the device code from the caller', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        device_code: 'secret-device-code',
        user_code: 'ABCD-1234',
        verification_uri: 'https://microsoft.com/devicelogin',
        expires_in: 900,
        interval: 5,
      }),
    }));

    const flow = await requestDeviceCode('client-id');

    expect(flow.flowId).toBeTruthy();
    expect(flow.userCode).toBe('ABCD-1234');
    expect(flow.verificationUri).toBe('https://microsoft.com/devicelogin');
    expect(flow.interval).toBe(5);
    expect(JSON.stringify(flow)).not.toContain('secret-device-code');
  });

  it('reports pending while the user has not approved the code', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          device_code: 'device-code',
          user_code: 'WXYZ-9876',
          verification_uri: 'https://microsoft.com/devicelogin',
          expires_in: 900,
          interval: 5,
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({ error: 'authorization_pending' }),
      }));

    const flow = await requestDeviceCode('client-id');
    const result = await pollDeviceCode(flow.flowId);

    expect(result.status).toBe('pending');
    expect(result.retryAfter).toBeGreaterThan(0);
  });

  it('returns expired for an unknown flow', async () => {
    const result = await pollDeviceCode('missing-flow');
    expect(result.status).toBe('expired');
  });

  it('returns the tokens when Microsoft approves the code', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          device_code: 'device-code',
          user_code: 'CODE-0001',
          verification_uri: 'https://microsoft.com/devicelogin',
          expires_in: 900,
          interval: 5,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'microsoft-access-token',
          refresh_token: 'microsoft-refresh-token',
        }),
      }));

    const flow = await requestDeviceCode('client-id');
    const result = await pollDeviceCode(flow.flowId);

    expect(result).toEqual({
      status: 'complete',
      accessToken: 'microsoft-access-token',
      refreshToken: 'microsoft-refresh-token',
    });
  });
});
