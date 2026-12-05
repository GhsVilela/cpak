import crypto from 'crypto';
import { XBOX_SCOPE } from './adapters/xbox.js';

const DEVICE_CODE_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode';
const TOKEN_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token';
const FLOW_TTL_MS = 15 * 60 * 1000;

interface DeviceFlow {
  id: string;
  deviceCode: string;
  clientId: string;
  intervalMs: number;
  expiresAt: number;
  lastPollAt: number;
}

export interface StartedDeviceFlow {
  flowId: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete?: string;
  expiresIn: number;
  interval: number;
}

export type DevicePollResult =
  | { status: 'pending'; retryAfter: number }
  | { status: 'slow_down'; retryAfter: number }
  | { status: 'expired'; error: string }
  | { status: 'denied'; error: string }
  | { status: 'error'; error: string }
  | { status: 'complete'; accessToken: string; refreshToken: string | null };

const flows = new Map<string, DeviceFlow>();

function pruneFlows(): void {
  const now = Date.now();
  for (const [id, flow] of flows) {
    if (flow.expiresAt <= now) {
      flows.delete(id);
    }
  }
}

export async function requestDeviceCode(clientId: string): Promise<StartedDeviceFlow> {
  const response = await fetch(DEVICE_CODE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      scope: XBOX_SCOPE,
    }).toString(),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Microsoft device-code request failed (${response.status}): ${text}`);
  }

  const data = await response.json() as {
    device_code: string;
    user_code: string;
    verification_uri: string;
    verification_uri_complete?: string;
    expires_in: number;
    interval?: number;
  };

  pruneFlows();
  const id = crypto.randomUUID();
  const intervalSeconds = Math.max(5, Number(data.interval) || 5);
  const expiresIn = Number(data.expires_in) || 900;

  flows.set(id, {
    id,
    deviceCode: data.device_code,
    clientId,
    intervalMs: intervalSeconds * 1000,
    expiresAt: Date.now() + Math.min(expiresIn * 1000, FLOW_TTL_MS),
    lastPollAt: 0,
  });

  return {
    flowId: id,
    userCode: data.user_code,
    verificationUri: data.verification_uri || 'https://microsoft.com/devicelogin',
    verificationUriComplete: data.verification_uri_complete,
    expiresIn,
    interval: intervalSeconds,
  };
}

export async function pollDeviceCode(flowId: string): Promise<DevicePollResult> {
  const flow = flows.get(flowId);
  if (!flow) {
    return { status: 'expired', error: 'This Xbox sign-in flow has expired. Start again.' };
  }

  const now = Date.now();
  if (flow.expiresAt <= now) {
    flows.delete(flowId);
    return { status: 'expired', error: 'This Xbox sign-in code has expired. Start again.' };
  }

  // Do not hammer Microsoft if the browser polls faster than the advertised interval.
  if (now - flow.lastPollAt < flow.intervalMs) {
    return {
      status: 'pending',
      retryAfter: Math.max(1, Math.ceil((flow.intervalMs - (now - flow.lastPollAt)) / 1000)),
    };
  }
  flow.lastPollAt = now;

  let response: Response;
  try {
    response = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: flow.clientId,
        device_code: flow.deviceCode,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        scope: XBOX_SCOPE,
      }).toString(),
    });
  } catch {
    return { status: 'pending', retryAfter: Math.ceil(flow.intervalMs / 1000) };
  }

  const data = await response.json().catch(() => ({})) as {
    access_token?: string;
    refresh_token?: string;
    error?: string;
    error_description?: string;
  };

  if (response.ok && data.access_token) {
    flows.delete(flowId);
    return {
      status: 'complete',
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? null,
    };
  }

  switch (data.error) {
    case 'authorization_pending':
      return { status: 'pending', retryAfter: Math.ceil(flow.intervalMs / 1000) };
    case 'slow_down':
      flow.intervalMs += 5_000;
      return { status: 'slow_down', retryAfter: Math.ceil(flow.intervalMs / 1000) };
    case 'expired_token':
      flows.delete(flowId);
      return { status: 'expired', error: 'This Xbox sign-in code has expired. Start again.' };
    case 'authorization_declined':
    case 'access_denied':
      flows.delete(flowId);
      return { status: 'denied', error: 'Xbox sign-in was cancelled.' };
    default:
      return {
        status: 'error',
        error: data.error_description || data.error || 'Xbox sign-in failed.',
      };
  }
}

/** Test helper: clear all in-flight device flows. */
export function clearDeviceCodeFlows(): void {
  flows.clear();
}
