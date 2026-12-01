import test from 'node:test';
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
  const s = await start(0);
  const url = `ws://127.0.0.1:${(s.address() as AddressInfo).port}/ws`;
  const a = new WebSocket(url), b = new WebSocket(url);
  try {
    const ma = next(a), mb = next(b);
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
