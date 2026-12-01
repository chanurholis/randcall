// Usage: node scripts/admin.ts reports [--since 24h] | ban <identity> [hours=24] | unban <identity>
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function run(argv: string[], dir = process.env.DATA_DIR ?? 'data', now = Date.now()): string {
  const [cmd, a, b] = argv;
  if (cmd === 'reports') {
    const i = argv.indexOf('--since');
    const m = /^(\d+)([hd])$/.exec(i < 0 ? '24h' : argv[i + 1] ?? '');
    if (!m) throw new Error('--since expects e.g. 24h or 7d');
    const since = now - +m[1] * (m[2] === 'd' ? 24 : 1) * 3600e3;
    let lines: string[] = [];
    try { lines = readFileSync(join(dir, 'reports.jsonl'), 'utf8').split('\n').filter(Boolean); } catch { /* none */ }
    return lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((r) => r?.ts > since)
      .map((r) => `${new Date(r.ts).toISOString()} ${r.matchId} reported=${r.reported.join(',')} reporter=${r.reporter[0]} ${r.reason}`).join('\n');
  }
  if ((cmd === 'ban' || cmd === 'unban') && a) {
    const hours = b === undefined ? 24 : Number(b);
    if (!Number.isFinite(hours) || hours <= 0 || hours > 8760) throw new Error('hours must be in (0, 8760]');
    mkdirSync(dir, { recursive: true });
    const ev = cmd === 'ban' ? { ts: now, action: 'ban', identity: a, until: now + hours * 3600e3 } : { ts: now, action: 'unban', identity: a };
    appendFileSync(join(dir, 'bans.jsonl'), JSON.stringify(ev) + '\n');
    return cmd === 'ban' ? `banned ${a} for ${hours}h` : `unbanned ${a}`;
  }
  throw new Error('usage: reports [--since 24h] | ban <identity> [hours=24] | unban <identity>');
}

if (import.meta.main) {
  try { console.log(run(process.argv.slice(2))); } catch (e) { console.error((e as Error).message); process.exit(1); }
}
