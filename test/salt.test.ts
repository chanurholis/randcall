import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from '../server/index.ts';

async function run(salt: string | undefined) {
  const old = process.env.SALT;
  if (salt === undefined) delete process.env.SALT; else process.env.SALT = salt;
  const lines: string[] = [];
  const s = await start(0, {}, (_l, m) => { lines.push(m); });
  s.close();
  if (old === undefined) delete process.env.SALT; else process.env.SALT = old;
  return lines;
}

test('start warns when SALT is unset', async () => {
  const lines = await run(undefined);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /SALT/);
});

test('start does not warn when SALT is set', async () => {
  assert.deepEqual(await run('x'), []);
});
