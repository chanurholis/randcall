import { test, expect, type Page } from '@playwright/test';

const live = (p: Page) => p.locator('#remote').evaluate((v: HTMLVideoElement) => v.videoWidth > 0 && !v.paused);
const queued = async (p: Page) => (await p.locator('#status').textContent()) === 'Looking for someone...';

test('next re-pairs everyone; stop ends partner with reason leave', async ({ context: ctx }) => {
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

test('rate-limited second next recovers into the queue and re-matches', async ({ context: ctx }) => {
  const pages = [await ctx.newPage(), await ctx.newPage(), await ctx.newPage()];
  for (const p of pages) {
    await p.goto('/');
    await p.check('#agree');
    await p.click('#start');
  }
  const state = () => Promise.all(pages.map(async (p) => ((await live(p)) ? 'live' : (await queued(p)) ? 'queued' : 'other')));
  await expect.poll(async () => (await state()).filter((x) => x === 'live').length, { timeout: 30000 }).toBe(2);
  const a = pages[(await state()).indexOf('live')];
  await a.click('#next');
  // A is re-matched with the queued third page; force a second next inside the 2 s server window
  await expect.poll(async () => /^(Matched|Connected)/.test((await a.locator('#status').textContent()) ?? ''), { timeout: 30000 }).toBe(true);
  await a.evaluate(() => { const n = document.getElementById('next') as HTMLButtonElement; n.disabled = false; n.click(); });
  await expect.poll(async () => (await live(a)) && (await state()).filter((x) => x === 'live').length >= 2, { timeout: 30000 }).toBe(true);
});
