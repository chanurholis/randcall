import test from 'node:test';
import assert from 'node:assert';
import { Matcher } from '../server/matcher.ts';

test('pair: second joiner matches first', () => {
  const m = new Matcher();
  assert.equal(m.join('a'), null);
  assert.deepEqual(m.join('b'), ['a', 'b']);
  assert.equal(m.join('a'), null); // already paired
});

test('next: leaves partner, no back-to-back rematch', () => {
  const m = new Matcher();
  m.join('a'); m.join('b');
  assert.deepEqual(m.next('a'), { left: 'b', pair: null }); // b idle, not rematched
  assert.equal(m.join('b'), null); // b can't rematch a
  assert.deepEqual(m.join('c'), ['a', 'c']); // a waiting, c takes a (FIFO)
});

test('no-rematch skips last partner but takes next in queue', () => {
  const m = new Matcher();
  m.join('a'); m.join('b');
  m.next('a'); // a waits, b idle
  m.join('c'); // c pairs with a
  m.next('c'); // c waits (last a), a idle
  m.join('a'); // a skips c? a's last is c -> waits
  assert.deepEqual(m.join('d'), ['c', 'd']);
});

test('leave: from queue and from call', () => {
  const m = new Matcher();
  m.join('a');
  assert.equal(m.leave('a'), null);
  assert.equal(m.join('b'), null); // a gone from queue
  m.join('c');
  assert.equal(m.leave('b'), 'c');
});

test('disconnect: partner freed, history cleared', () => {
  const m = new Matcher();
  m.join('a'); m.join('b');
  assert.equal(m.disconnect('a'), 'b');
  assert.equal(m.join('b'), null);
  assert.deepEqual(m.join('a'), ['b', 'a']); // a reconnected, fresh
});

test('preference: matches same lang, skips others, falls back after 10s', () => {
  let t = 0;
  const m = new Matcher(() => t);
  m.join('a', { lang: 'en' });
  assert.equal(m.join('b', { lang: 'id' }), null); // mismatch
  assert.equal(m.join('c'), null); // a prefers en, b prefers id; c has neither
  assert.deepEqual(m.join('d', { lang: 'en' }), ['a', 'd']); // preferred match
  t = 10_000; // b's fallback expired
  assert.deepEqual(m.join('e'), ['b', 'e']);
});

test('preference fallback keeps no-rematch rule', () => {
  let t = 0;
  const m = new Matcher(() => t);
  m.join('a', { lang: 'en' }); m.join('b', { lang: 'en' });
  m.next('a', { lang: 'en' }); // a waits, b idle
  t = 20_000;
  assert.equal(m.join('b'), null); // last partner still blocked
});

test('tick: two waiters pair after fallback without a new join', () => {
  let t = 0;
  const m = new Matcher(() => t);
  m.join('a', { lang: 'en' });
  m.join('b');
  assert.deepEqual(m.tick(), []);
  t = 10_000;
  assert.deepEqual(m.tick(), [['a', 'b']]);
});

test('tick: pref waiter takes no-pref waiter after its own 10s, not before', () => {
  let t = 0;
  const m = new Matcher(() => t);
  m.join('b');
  m.join('a', { lang: 'en' }); // b has no pref but a's pref blocks b
  t = 9_999;
  assert.deepEqual(m.tick(), []);
  t = 10_000;
  assert.deepEqual(m.tick(), [['b', 'a']]);
});
