import test from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, appendFileSync } from 'node:fs';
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

test('admin: default since, hours bounds, bad lines skipped', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rc-'));
  new Reports(dir).add('mA', identity('ip1'), identity('ipX'), 'x');
  assert.match(run(['reports'], dir), /mA reported=ipX/);
  for (const h of ['Infinity', '0', '-1', 'abc', '9000']) assert.throws(() => run(['ban', 'ipQ', h], dir), /hours/);
  run(['ban', 'ipA'], dir);
  appendFileSync(join(dir, 'bans.jsonl'), 'null\n{bad\n');
  run(['ban', 'ipB'], dir);
  const r = new Reports(dir);
  assert.equal(r.banned(['ipA']), true);
  assert.equal(r.banned(['ipB']), true);
  assert.equal(r.banned(['ipQ']), false);
});

test('reports: bad line in reports.jsonl does not drop later reports', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rc-'));
  const w = new Reports(dir);
  w.add('m1', identity('ip1'), identity('ipX'), 'x');
  appendFileSync(join(dir, 'reports.jsonl'), '{bad\nnull\n');
  w.add('m2', identity('ip2'), identity('ipX'), 'x');
  w.add('m3', identity('ip3'), identity('ipX'), 'x');
  assert.equal(new Reports(dir).banned(identity('ipX')), true);
});
