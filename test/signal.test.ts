import test from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pjoin } from 'node:path';
import assert from 'node:assert';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { start } from '../server/index.ts';
import { parse } from '../server/protocol.ts';

const next = (ws: WebSocket) => new Promise<any>((r) => ws.once('message', (d) => r(JSON.parse(String(d)))));

test('protocol: parse validates', () => {
  assert.equal(parse('nope'), null);
  assert.equal(parse('{"t":"join"}'), null);
  assert.equal(parse('{"t":"signal","matchId":"a"}'), null);
  assert.ok(parse('{"t":"signal","matchId":"a","data":{}}'));
});

test('ws: signal relayed within match, foreign matchId dropped', async () => {
  const s = await start(0, { dataDir: mkdtempSync(pjoin(tmpdir(), 'rc-')) });
  const url = `ws://127.0.0.1:${(s.address() as AddressInfo).port}/ws`;
  const a = new WebSocket(url), b = new WebSocket(url);
  try {
    await Promise.all([new Promise((r) => a.once('open', r)), new Promise((r) => b.once('open', r))]);
    const ma = next(a), mb = next(b);
    a.send(JSON.stringify({ t: 'join', consent: true })); b.send(JSON.stringify({ t: 'join', consent: true }));
    const [{ matchId }] = await Promise.all([ma, mb]);
    a.send(JSON.stringify({ t: 'signal', matchId: 'other', data: 'bad' }));
    a.send(JSON.stringify({ t: 'signal', matchId, data: 'good' }));
    const got = await next(b);
    assert.equal(got.data, 'good');
    const er = next(a);
    a.send('not json');
    assert.deepEqual(await er, { t: 'error', code: 'bad_request' });
    // oversized: ws closes the sender (1009) and nothing is relayed
    let relayed = false;
    b.on('message', () => { relayed = true; });
    const closed = new Promise((r) => a.once('close', r));
    a.send(JSON.stringify({ t: 'signal', matchId, data: 'x'.repeat(32 * 1024) }));
    await closed;
    assert.equal(relayed, false);
  } finally { a.close(); b.close(); s.close(); }
});

test('ws: A next -> A and C matched, B re-queued', async () => {
  const s = await start(0, { dataDir: mkdtempSync(pjoin(tmpdir(), 'rc-')) });
  const url = `ws://127.0.0.1:${(s.address() as AddressInfo).port}/ws`;
  const [a, b, c] = [new WebSocket(url), new WebSocket(url), new WebSocket(url)];
  const join = (w: WebSocket) => w.send(JSON.stringify({ t: 'join', consent: true }));
  try {
    await Promise.all([a, b, c].map((w) => new Promise((r) => w.once('open', r))));
    const ma = next(a), mb = next(b);
    join(a); join(b);
    const [m1] = await Promise.all([ma, mb]);
    join(c); // queued
    const ea = next(b), ma2 = next(a), mc = next(c);
    a.send(JSON.stringify({ t: 'next', matchId: m1.matchId }));
    const ended = await ea;
    assert.deepEqual(ended, { t: 'ended', matchId: m1.matchId, reason: 'next' });
    const [m2, m3] = await Promise.all([ma2, mc]);
    assert.equal(m2.t, 'matched'); assert.equal(m2.matchId, m3.matchId);
    assert.notEqual(m2.matchId, m1.matchId);
    // B is NOT auto-queued: fresh D joins and must stay waiting (not matched with B)
    const d = new WebSocket(url);
    await new Promise((r) => d.once('open', r));
    let dMatched = false;
    d.on('message', () => { dMatched = true; });
    join(d);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(dMatched, false);
    // B's client re-joins on ended -> pairs with D
    const mb2 = next(b);
    join(b);
    assert.equal((await mb2).t, 'matched');
    d.close();
  } finally { a.close(); b.close(); c.close(); s.close(); }
});

test('ws: heartbeat terminates a silent client, partner is told disconnect; live client stays', async () => {
  const s = await start(0, { dataDir: mkdtempSync(pjoin(tmpdir(), 'rc-')), heartbeatMs: 50 });
  const url = `ws://127.0.0.1:${(s.address() as AddressInfo).port}/ws`;
  const a = new WebSocket(url), b = new WebSocket(url, { autoPong: false });
  try {
    await Promise.all([new Promise((r) => a.once('open', r)), new Promise((r) => b.once('open', r))]);
    const ma = next(a), mb = next(b);
    a.send(JSON.stringify({ t: 'join', consent: true })); b.send(JSON.stringify({ t: 'join', consent: true }));
    await Promise.all([ma, mb]);
    const ended = next(a);
    const bClosed = new Promise((r) => b.once('close', r));
    const e = await ended;
    assert.equal(e.t, 'ended'); assert.equal(e.reason, 'disconnect');
    await bClosed;
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(a.readyState, WebSocket.OPEN);
  } finally { a.close(); b.close(); s.close(); }
});

test('ws: join without consent → bad_request', async () => {
  const s = await start(0, { dataDir: mkdtempSync(pjoin(tmpdir(), 'rc-')) });
  const w = new WebSocket(`ws://127.0.0.1:${(s.address() as AddressInfo).port}/ws`);
  try {
    await new Promise((r) => w.once('open', r));
    const er = next(w);
    w.send(JSON.stringify({ t: 'join' }));
    assert.deepEqual(await er, { t: 'error', code: 'bad_request' });
    const er2 = next(w);
    w.send(JSON.stringify({ t: 'join', consent: false }));
    assert.equal((await er2).code, 'bad_request');
  } finally { w.close(); s.close(); }
});

test('ws: signal relays only known fields and caps a flood', async () => {
  const s = await start(0, { dataDir: mkdtempSync(pjoin(tmpdir(), 'rc-')) });
  const url = `ws://127.0.0.1:${(s.address() as AddressInfo).port}/ws`;
  const a = new WebSocket(url), b = new WebSocket(url);
  try {
    await Promise.all([new Promise((r) => a.once('open', r)), new Promise((r) => b.once('open', r))]);
    const ma = next(a), mb = next(b);
    a.send(JSON.stringify({ t: 'join', consent: true })); b.send(JSON.stringify({ t: 'join', consent: true }));
    const [{ matchId }] = await Promise.all([ma, mb]);
    const got: any[] = [], errs: any[] = [];
    b.on('message', (d) => got.push(JSON.parse(String(d))));
    a.on('message', (d) => errs.push(JSON.parse(String(d))));
    a.send(JSON.stringify({ t: 'signal', matchId, data: 'x', extra: 1, admin: true }));
    await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(got, [{ t: 'signal', matchId, data: 'x' }]);
    for (let i = 0; i < 200; i++) a.send(JSON.stringify({ t: 'signal', matchId, data: i }));
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(got.length <= 51, `relayed ${got.length}`);
    assert.ok(got.length >= 40);
    assert.equal(errs.filter((e) => e.code === 'rate_limited').length, 1);
  } finally { a.close(); b.close(); s.close(); }
});
