import { test, expect } from '@playwright/test';

test('ICE failure right after Next recovers without Stop', async ({ context: ctx }) => {
  await ctx.addInitScript(() => {
    const W = window as any;
    W.pcs = [];
    const Orig = RTCPeerConnection;
    W.RTCPeerConnection = function (...a: any[]) { const p = new (Orig as any)(...a); W.pcs.push(p); return p; };
  });
  const pages = [await ctx.newPage(), await ctx.newPage(), await ctx.newPage()];
  for (const p of pages) { await p.goto('/'); await p.check('#agree'); await p.click('#start'); }
  const live = (p: typeof pages[0]) => p.locator('#remote').evaluate((v: HTMLVideoElement) => v.videoWidth > 0 && !v.paused);
  const liveIdx = async () => (await Promise.all(pages.map(live))).indexOf(true);
  await expect.poll(liveIdx, { timeout: 30000 }).toBeGreaterThanOrEqual(0);
  const a = await liveIdx();
  const pg = pages[a];
  const before = await pg.evaluate(() => (window as any).pcs.length);

  await pg.click('#next');
  // wait for the new match's pc, then fail it
  await pg.waitForFunction((n) => (window as any).pcs.length > n, before);
  await pg.evaluate(() => {
    const pc = (window as any).pcs.at(-1);
    Object.defineProperty(pc, 'connectionState', { value: 'failed' });
    pc.dispatchEvent(new Event('connectionstatechange'));
  });
  await expect.poll(async () => (await live(pg)) || (await pg.locator('#status').textContent()) === 'Looking for someone...', { timeout: 30000 }).toBe(true);
  await expect(pg.locator('#status')).not.toHaveText(/Error|Stopped|Disconnected/);
  await expect(pg.locator('#again')).toBeHidden();
});
