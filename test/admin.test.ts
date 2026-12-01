import test from 'node:test';
import assert from 'node:assert';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Reports, identity } from '../server/safety.ts';
import { run } from '../scripts/admin.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('admin: reports list, ban/unban honored live, unban overrides threshold', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rc-'));
  const r = new Reports(dir);
  const bad = identity('ipX'), good = identity('ipY');
  assert.equal(run(['reports'], dir), '');
  for (const n of [1, 2, 3]) r.add('m' + n, identity('ip' + n), bad, 'spam');
  assert.equal(r.banned(bad), true);
  assert.match(run(['reports', '--since', '24h'], dir), /m1 reported=ipX/);

  run(['ban', 'ipY', '1'], dir);
  await sleep(1100);
  assert.equal(r.banned(good), true);

  await sleep(10);
  run(['unban', 'ipY'], dir);
  run(['unban', 'ipX'], dir);
  await sleep(1100);
  assert.equal(r.banned(good), false);
  assert.equal(r.banned(bad), false); // overrides threshold
  await sleep(10);
  for (const n of [4, 5, 6]) r.add('n' + n, identity('ip' + n), bad, 'again');
  assert.equal(r.banned(bad), true); // fresh reports re-ban

  const out = execFileSync('node', ['scripts/admin.ts', 'ban', 'ipZ'], { env: { ...process.env, DATA_DIR: dir } });
  assert.match(out.toString(), /banned ipZ for 24h/);
});
