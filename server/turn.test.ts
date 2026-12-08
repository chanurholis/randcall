import test from 'node:test';
import assert from 'node:assert/strict';
import { CF_TTL_S, CF_URL, cloudflareIce, iceServers, sign } from './turn.ts';

test('known vector', () => {
  assert.equal(sign('s3cret', '1700003600:abc'), 'Fe5EJwoqvfV1NLt6WgDwx7yTyxg=');
});

test('ice shape and expiry', () => {
  const env = { TURN_SECRET: 's3cret', TURN_URLS: 'turn:a:3478,turns:a:5349' };
  const [stun, turn] = iceServers(env, () => 1700000000_500) as any[];
  assert.deepEqual(stun.urls, ['stun:stun.l.google.com:19302']);
  assert.deepEqual(turn.urls, ['turn:a:3478', 'turns:a:5349']);
  assert.match(turn.username, /^1700003600:[0-9a-f]+$/);
  assert.equal(turn.credential, sign('s3cret', turn.username));
  const [x, y] = [iceServers(env)[1], iceServers(env)[1]] as any[];
  assert.notEqual(x.username, y.username);
  assert.notEqual(x.credential, y.credential);
  assert.equal(iceServers({}).length, 1);
});

test('cloudflare: posts ttl with bearer token, returns iceServers; null when unset', async () => {
  const ice = [{ urls: ['stun:stun.cloudflare.com:3478'] }, { urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'u', credential: 'c' }];
  let seen: any;
  const fake = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response(JSON.stringify({ iceServers: ice }), { status: 201 }); }) as typeof fetch;
  assert.deepEqual(await cloudflareIce({ CF_TURN_KEY_ID: 'k1', CF_TURN_KEY_API_TOKEN: 't0k' }, fake), ice);
  assert.equal(seen.url, CF_URL('k1'));
  assert.equal(seen.init.method, 'POST');
  assert.equal((seen.init.headers as any).authorization, 'Bearer t0k');
  assert.deepEqual(JSON.parse(seen.init.body), { ttl: CF_TTL_S });
  assert.equal(await cloudflareIce({}, fake), null);
  const fail = (async () => new Response('no', { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(cloudflareIce({ CF_TURN_KEY_ID: 'k1', CF_TURN_KEY_API_TOKEN: 'bad' }, fail), /401/);
});
