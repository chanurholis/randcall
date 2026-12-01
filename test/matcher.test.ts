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
