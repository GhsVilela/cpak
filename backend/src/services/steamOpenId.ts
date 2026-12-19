const STEAM_OPENID_ENDPOINT = 'https://steamcommunity.com/openid/login';
const STEAM_ID_PREFIX = 'https://steamcommunity.com/openid/id/';

export interface SteamAssertionQuery {
  [key: string]: string | string[] | undefined;
}

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Build a Steam OpenID 2.0 login URL. This authenticates the user and returns
 * their SteamID64; it does not grant access to the Steam Web API.
 */
export function buildSteamLoginUrl(returnTo: string, realm: string): string {
  const params = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': returnTo,
    'openid.realm': realm,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
  });

  return `${STEAM_OPENID_ENDPOINT}?${params.toString()}`;
}

export function extractSteamId(claimedId: string | undefined): string | null {
  if (!claimedId || !claimedId.startsWith(STEAM_ID_PREFIX)) {
    return null;
  }

  const steamId = claimedId.slice(STEAM_ID_PREFIX.length);
  return /^\d{17}$/.test(steamId) ? steamId : null;
}

/**
 * Validate a Steam OpenID assertion server-side and return the SteamID64.
 * Steam must confirm the assertion; trusting the callback query alone would
 * allow anyone to forge a Steam ID.
 */
export async function validateSteamAssertion(query: SteamAssertionQuery): Promise<string | null> {
  const mode = firstValue(query['openid.mode']);
  if (mode !== 'id_res') {
    return null;
  }

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (!key.startsWith('openid.')) continue;
    const raw = firstValue(value);
    if (raw !== undefined) {
      params.set(key, raw);
    }
  }
  params.set('openid.mode', 'check_authentication');

  let response: Response;
  try {
    response = await fetch(STEAM_OPENID_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return null;
  }

  if (!response.ok) {
    return null;
  }

  const body = await response.text();
  const isValid = body
    .split('\n')
    .map((line) => line.trim())
    .some((line) => line === 'is_valid:true');

  if (!isValid) {
    return null;
  }

  return extractSteamId(firstValue(query['openid.claimed_id']));
}
