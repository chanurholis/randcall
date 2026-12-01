import { createHash, randomBytes } from 'node:crypto';

export const MAX_SOCKETS_PER_IP = 4;
export const NEXT_INTERVAL_MS = 2000;
const SALT = process.env.SALT ?? randomBytes(16).toString('hex');

export const ipHash = (ip: string, salt = SALT) => createHash('sha256').update(salt + ip).digest('hex');

/** X-Forwarded-For (last hop, set by caddy) is read only when TRUST_PROXY=1. */
export function clientIp(remote: string | undefined, xff?: string | string[], trust = process.env.TRUST_PROXY === '1') {
  const fwd = Array.isArray(xff) ? xff[0] : xff;
  return (trust && fwd ? fwd.split(',').at(-1)!.trim() : remote) ?? '';
}

/** Counts open sockets per IP hash. acquire() false = over the limit. */
export class SocketLimiter {
  private n = new Map<string, number>();
  acquire(h: string): boolean {
    const c = this.n.get(h) ?? 0;
    if (c >= MAX_SOCKETS_PER_IP) return false;
    this.n.set(h, c + 1); return true;
  }
  release(h: string) {
    const c = (this.n.get(h) ?? 0) - 1;
    if (c > 0) this.n.set(h, c); else this.n.delete(h);
  }
}

/** Per-key (socket id) limiter: allow() true at most once per intervalMs. */
export class NextLimiter {
  private last = new Map<string, number>();
  private now: () => number;
  constructor(now: () => number = Date.now) { this.now = now; }
  allow(id: string): boolean {
    const t = this.now(), l = this.last.get(id);
    if (l !== undefined && t - l < NEXT_INTERVAL_MS) return false;
    this.last.set(id, t); return true;
  }
  forget(id: string) { this.last.delete(id); }
}
