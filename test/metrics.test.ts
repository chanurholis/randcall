import test from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { start } from '../server/index.ts';

test('metrics: online, queued, matches_total, reports_total', async () => {
  const s = await start(0, { dataDir: mkdtempSync(join(tmpdir(), 'rc-')) });
  const port = (s.address() as AddressInfo).port;
  const get = async () => (await (await fetch(`http://127.0.0.1:${port}/metrics`)).text());
  const open = (): Promise<WebSocket> => new Promise((r) => { const w = new WebSocket(`ws://127.0.0.1:${port}/ws`); w.on('open', () => r(w)); });
  try {
    const t0 = await get();
    for (const k of ['online', 'queued', 'matches_total', 'reports_total']) assert.match(t0, new RegExp(`# TYPE ${k} (gauge|counter)\\n${k} 0\\n`));
    const a = await open(), b = await open();
    a.send(JSON.stringify({ t: 'join', consent: true, deviceId: 'a' }));
    await new Promise((r) => setTimeout(r, 100));
    assert.match(await get(), /online 2\n[\s\S]*queued 1\n/);
    b.send(JSON.stringify({ t: 'join', consent: true, deviceId: 'b' }));
    const mid = await new Promise<string>((r) => a.on('message', (d) => { const m = JSON.parse(String(d)); if (m.t === 'matched') r(m.matchId); }));
    a.send(JSON.stringify({ t: 'report', matchId: mid, reason: 'spam' }));
    await new Promise((r) => setTimeout(r, 100));
    assert.match(await get(), /queued 0\n[\s\S]*matches_total 1\n[\s\S]*reports_total 1\n/);
    a.close(); b.close();
    const proxied = await fetch(`http://127.0.0.1:${port}/metrics`, { headers: { 'x-forwarded-for': '203.0.113.9' } });
    assert.equal(proxied.status, 404, 'metrics hidden from proxied (public) requests');
  } finally { s.close(); }
});
