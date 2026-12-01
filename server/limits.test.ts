import test from 'node:test';
import assert from 'node:assert/strict';
import { SocketLimiter, NextLimiter, ipHash, clientIp, MAX_SOCKETS_PER_IP } from './limits.ts';

test('next: 1 per 2s', () => {
  let t = 1000;
  const l = new NextLimiter(() => t);
  assert.ok(l.allow('a'));
  t += 1999; assert.ok(!l.allow('a'));
  assert.ok(l.allow('b'));
  t += 1; assert.ok(l.allow('a'));
});

test('sockets per ip hash capped, released on close', () => {
  const l = new SocketLimiter(), h = ipHash('1.2.3.4', 's');
  for (let i = 0; i < MAX_SOCKETS_PER_IP; i++) assert.ok(l.acquire(h));
  assert.ok(!l.acquire(h));
  assert.ok(l.acquire(ipHash('5.6.7.8', 's')));
  l.release(h); assert.ok(l.acquire(h));
});

test('hash hides ip; xff only when trusted', () => {
  assert.ok(!ipHash('1.2.3.4', 's').includes('1.2.3.4'));
  assert.equal(clientIp('9.9.9.9', '1.1.1.1', false), '9.9.9.9');
  assert.equal(clientIp('9.9.9.9', '7.7.7.7, 1.1.1.1', true), '1.1.1.1');
});
