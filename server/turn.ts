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
