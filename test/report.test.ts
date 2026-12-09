import test from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { start } from '../server/index.ts';
import { Reports, identity, DAY_MS } from '../server/safety.ts';

test('reports: threshold needs 3 distinct reporters, expires after 24h, survives restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rc-'));
  let t = 1000;
  const r = new Reports(dir, () => t);
  const bad = identity('ipX', 'dev'), rep = (n: number) => identity('ip' + n);
  r.add('m1', rep(1), bad, 'spam'); r.add('m2', rep(1), bad, 'spam'); r.add('m3', rep(2), bad, 'spam');
  assert.equal(r.banned(bad), false);
  r.add('m4', rep(3), bad, 'x'.repeat(500));
  assert.equal(r.banned(bad), true);
  assert.equal(r.banned(identity('ipX')), true); // same ip, other device
  assert.equal(r.banned(identity('other', 'dev')), true); // same device, other ip
  assert.equal(r.banned(identity('other')), false);
  assert.ok(JSON.parse(readFileSync(join(dir, 'reports.jsonl'), 'utf8').split('\n')[3]).reason.length <= 100);
  assert.equal(new Reports(dir, () => t).banned(bad), true);
  t += 24 * 3600 * 1000 + 1;
  assert.equal(r.banned(bad), false);
});

test('reports: rotating deviceIds from one ip do not ban', () => {
  const r = new Reports(mkdtempSync(join(tmpdir(), 'rc-')), () => 1000);
  const bad = identity('ipX', 'dev');
  for (let i = 0; i < 5; i++) r.add('m' + i, identity('ipR', 'd' + i), bad, 'spam');
  assert.equal(r.banned(bad), false);
});

test('ws: report ends match, 3 reporters ban the reported, banned socket closed', async () => {
  process.env.TRUST_PROXY = '1';
  const dir = mkdtempSync(join(tmpdir(), 'rc-'));
  const s = await start(0, { dataDir: dir });
  const url = `ws://127.0.0.1:${(s.address() as AddressInfo).port}/ws`;
  const msg = (ws: WebSocket) => new Promise<any>((r) => ws.once('message', (d) => r(JSON.parse(String(d)))));
  const open = async (ip: string) => { const w = new WebSocket(url, { headers: { 'x-forwarded-for': ip } }); await new Promise((r) => w.once('open', r)); return w; };
  const send = (w: WebSocket, m: object) => w.send(JSON.stringify(m));
  try {
    for (let i = 0; i < 3; i++) {
      const bad = await open('9.9.9.9'), good = await open('1.1.1.' + i);
      const mb = msg(bad), mg = msg(good);
      send(bad, { t: 'join', consent: true, deviceId: 'bad' }); send(good, { t: 'join', consent: true, deviceId: 'good' + i });
      const [{ matchId }] = await Promise.all([mb, mg]);
      const closed = new Promise((r) => bad.once('close', r)), ended = msg(bad), banned = i === 2 ? new Promise<any>((r) => bad.on('message', (d) => { const j = JSON.parse(String(d)); if (j.t === 'error') r(j); })) : null;
      send(good, { t: 'report', matchId, reason: 'nsfw' });
      assert.deepEqual(await ended, { t: 'ended', matchId, reason: 'report' });
      if (i === 2) {
        assert.deepEqual(await banned, { t: 'error', code: 'banned' });
        await closed;
      }
      bad.close(); good.close();
    }
    const again = new WebSocket(url, { headers: { 'x-forwarded-for': '9.9.9.9' } });
    const e = msg(again), c = new Promise((r) => again.once('close', r));
    assert.deepEqual(await e, { t: 'error', code: 'banned' }); await c;
  } finally { s.close(); }
});

test('reports: only the last 24h is held in memory, on add and on load', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rc-'));
  let t = 1000;
  const r = new Reports(dir, () => t);
  const bad = identity('ipY'), rep = (n: number) => identity('ip' + n);
  r.add('m1', rep(1), bad, 'a'); r.add('m2', rep(2), bad, 'a');
  assert.equal(r.size, 2);
  t += DAY_MS + 1;
  r.add('m3', rep(3), bad, 'a');
  assert.equal(r.size, 1);
  assert.equal(r.banned(bad), false);
  assert.equal(readFileSync(join(dir, 'reports.jsonl'), 'utf8').trim().split('\n').length, 3);
  assert.equal(new Reports(dir, () => t).size, 1);
  assert.equal(new Reports(dir, () => t + DAY_MS).size, 0);
});
