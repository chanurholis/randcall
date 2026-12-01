import test from 'node:test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert';
import type { AddressInfo } from 'node:net';
import { start } from '../server/index.ts';

test('http: /healthz, /, traversal', async () => {
  const s = await start(0, { dataDir: mkdtempSync(join(tmpdir(), 'rc-')) });
  const base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  try {
    assert.equal((await fetch(base + '/healthz')).status, 200);
    const r = await fetch(base + '/');
    assert.equal(r.status, 200);
    assert.equal(await r.text(), readFileSync(new URL('../web/index.html', import.meta.url), 'utf8'));
    assert.notEqual((await fetch(base + '/%2e%2e/package.json')).status, 200);
  } finally { s.close(); }
});
