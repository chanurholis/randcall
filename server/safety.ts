import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { ipHash } from './limits.ts';

export const BAN_THRESHOLD = 3;
export const DAY_MS = 24 * 3600 * 1000;
export type Identity = string[]; // [ipHash, 'd:'+hash(deviceId)?]

export const identity = (ip: string, deviceId?: string): Identity =>
  [ip, ...(deviceId ? ['d:' + createHash('sha256').update(deviceId).digest('hex')] : [])];

type Rec = { ts: number; matchId: string; reporter: Identity; reported: Identity; reason: string };

/** Append-only reports.jsonl + in-memory bans (rebuilt from the file on start). */
export class Reports {
  private recs: Rec[] = [];
  private file: string;
  private now: () => number;
  constructor(dir = process.env.DATA_DIR ?? 'data', now: () => number = Date.now) {
    this.now = now;
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, 'reports.jsonl');
    try {
      for (const l of readFileSync(this.file, 'utf8').split('\n')) if (l) this.recs.push(JSON.parse(l));
    } catch { /* no file yet */ }
  }
  add(matchId: string, reporter: Identity, reported: Identity, reason: string) {
    const r = { ts: this.now(), matchId, reporter, reported, reason: reason.slice(0, 100) };
    this.recs.push(r);
    try { appendFileSync(this.file, JSON.stringify(r) + '\n'); } catch { /* keep in memory */ }
  }
  /** Banned if any key has ≥3 distinct reporters (by reporter ip hash; deviceId is client-supplied so can't count) in the last 24h. */
  banned(id: Identity): boolean {
    const since = this.now() - DAY_MS;
    return id.some((k) => new Set(this.recs
      .filter((r) => r.ts > since && r.reported.includes(k)).map((r) => r.reporter[0])).size >= BAN_THRESHOLD);
  }
}
export { ipHash };
