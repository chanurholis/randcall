import { test, expect } from '@playwright/test';

test('join carries the same deviceId after reload', async ({ context: ctx }) => {
  const page = await ctx.newPage();
  const ids: string[] = [];
  page.on('websocket', (ws) => ws.on('framesent', (f) => {
    try { const m = JSON.parse(String(f.payload)); if (m.t === 'join') ids.push(m.deviceId); } catch {}
  }));
  const start = async () => { await page.goto('/'); await page.check('#agree'); await page.click('#start'); };
  await start();
  await expect.poll(() => ids.length).toBe(1);
  await page.reload();
  await page.check('#agree'); await page.click('#start');
  await expect.poll(() => ids.length).toBe(2);
  expect(ids[0]).toBeTruthy();
  expect(ids[0].length).toBeLessThanOrEqual(64);
  expect(ids[1]).toBe(ids[0]);
});
