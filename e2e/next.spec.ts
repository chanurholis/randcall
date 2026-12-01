import { test, expect, type Page } from '@playwright/test';

const live = (p: Page) => p.locator('#remote').evaluate((v: HTMLVideoElement) => v.videoWidth > 0 && !v.paused);
const queued = async (p: Page) => (await p.locator('#status').textContent()) === 'Looking for someone...';

test('next re-pairs everyone; stop ends partner with reason leave', async ({ browser }) => {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const pages = [await ctx.newPage(), await ctx.newPage(), await ctx.newPage()];
  const ended: string[][] = [[], [], []];
  pages.forEach((p, i) => p.on('websocket', (ws) => ws.on('framereceived', (f) => {
    const m = JSON.parse(String(f.payload));
    if (m.t === 'ended') ended[i].push(m.reason);
  })));
  for (const p of pages) {
    await p.goto('/');
    await p.check('#agree');
    await p.click('#start');
  }
  const state = () => Promise.all(pages.map(async (p) => ((await live(p)) ? 'live' : (await queued(p)) ? 'queued' : 'other')));
  // 3 pages: exactly 2 in a live call, 1 queued, no stale video on the queued one
  const settled = async () => {
    const s = await state();
    return s.filter((x) => x === 'live').length === 2 && s.filter((x) => x === 'queued').length === 1;
  };
  await expect.poll(settled, { timeout: 30000 }).toBe(true);

  const a = (await state()).indexOf('live');
  await pages[a].click('#next');
  await expect.poll(settled, { timeout: 30000 }).toBe(true);

  // stop: leaver shows Start again; the other two end up paired
  const b = (await state()).indexOf('live');
  await pages[b].click('#stop');
  await expect(pages[b].locator('#again')).toBeVisible();
  expect(await pages[b].locator('#remote').evaluate((v: HTMLVideoElement) => v.srcObject)).toBeNull();
  const rest = pages.filter((_, i) => i !== b);
  await expect.poll(async () => (await Promise.all(rest.map(live))).every(Boolean), { timeout: 30000 }).toBe(true);
  expect(ended.some((r) => r.includes('leave'))).toBe(true);
});
