import { createHmac, randomBytes } from 'node:crypto';

export const TTL_S = 3600;
export const sign = (secret: string, username: string) => createHmac('sha1', secret).update(username).digest('base64');

export function iceServers(env: Record<string, string | undefined> = process.env, now = Date.now) {
  const ice: object[] = [{ urls: (env.STUN_URLS || 'stun:stun.l.google.com:19302').split(',') }];
  if (!env.TURN_SECRET || !env.TURN_URLS) return ice; // dev: STUN only
  const username = `${Math.floor(now() / 1000) + TTL_S}:${randomBytes(8).toString('hex')}`;
  ice.push({ urls: env.TURN_URLS.split(','), username, credential: sign(env.TURN_SECRET, username) });
  return ice;
}

export const CF_TTL_S = 4 * 3600; // longer than any expected call
export const CF_URL = (keyId: string) => `https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`;

/** Cloudflare Realtime TURN: short-lived iceServers for one match; null when unset or on failure (caller falls back to STUN). */
export async function cloudflareIce(env: Record<string, string | undefined> = process.env, fetchFn: typeof fetch = fetch): Promise<object[] | null> {
  const { CF_TURN_KEY_ID: id, CF_TURN_KEY_API_TOKEN: token } = env;
  if (!id || !token) return null;
  const res = await fetchFn(CF_URL(id), {
    method: 'POST', signal: AbortSignal.timeout(3000),
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ttl: CF_TTL_S }),
  });
  if (!res.ok) throw new Error(`cloudflare turn ${res.status}`);
  const { iceServers } = await res.json() as { iceServers?: object[] };
  if (!Array.isArray(iceServers) || !iceServers.length) throw new Error('cloudflare turn: no iceServers');
  return iceServers;
}
