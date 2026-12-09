import { appendFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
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
  private bansFile: string;
  private bansMtime = '';
  private bansChecked = 0;
  /** manual events by identity key: last ban/unban wins; unban also voids earlier reports */
  private manual = new Map<string, { action: string; ts: number; until?: number }>();
  constructor(dir = process.env.DATA_DIR ?? 'data', now: () => number = Date.now) {
    this.now = now;
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, 'reports.jsonl');
    this.bansFile = join(dir, 'bans.jsonl');
    let txt = '';
    try { txt = readFileSync(this.file, 'utf8'); } catch { /* no file yet */ }
    for (const l of txt.split('\n')) if (l) try { const r = JSON.parse(l); if (r?.reported && r.reporter) this.recs.push(r); } catch { /* skip bad line */ }
    this.prune();
  }
  /** number of reports held in memory (last 24h only) */
  get size() { return this.recs.length; }
  private prune() {
    const since = this.now() - DAY_MS;
    this.recs = this.recs.filter((r) => r.ts > since);
  }
  add(matchId: string, reporter: Identity, reported: Identity, reason: string) {
    const r = { ts: this.now(), matchId, reporter, reported, reason: reason.slice(0, 100) };
    this.recs.push(r);
    this.prune();
    try { appendFileSync(this.file, JSON.stringify(r) + '\n'); } catch { /* keep in memory */ }
  }
  /** Banned if any key has ≥3 distinct reporters (by reporter ip hash; deviceId is client-supplied so can't count) in the last 24h. */
  banned(id: Identity): boolean {
    this.loadBans();
    const now = this.now(), since = now - DAY_MS;
    return id.some((k) => {
      const m = this.manual.get(k);
      if (m?.action === 'ban' && m.until! > now) return true;
      const from = Math.max(since, m?.action === 'unban' ? m.ts : 0);
      return new Set(this.recs
        .filter((r) => r.ts > from && r.reported.includes(k)).map((r) => r.reporter[0])).size >= BAN_THRESHOLD;
    });
  }
  /** Re-read bans.jsonl when its mtime changes (stat at most once per second). */
  private loadBans() {
    const t = Date.now();
    if (t - this.bansChecked < 1000) return;
    this.bansChecked = t;
    let m: string;
    try { const st = statSync(this.bansFile); m = st.mtimeMs + ':' + st.size; } catch { return; }
    if (m === this.bansMtime) return;
    this.bansMtime = m;
    this.manual.clear();
    try {
      for (const l of readFileSync(this.bansFile, 'utf8').split('\n')) if (l) try { const e = JSON.parse(l); this.manual.set(e.identity, e); } catch { /* skip bad line */ }
    } catch { /* keep what parsed */ }
  }
}
export { ipHash };
