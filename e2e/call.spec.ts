import { test, expect } from '@playwright/test';

test('two pages see remote video', async ({ context: ctx }) => {
  const pages = [await ctx.newPage(), await ctx.newPage()];
  for (const p of pages) {
    await p.goto('/');
    await p.check('#agree');
    await p.click('#start');
  }
  for (const p of pages) {
    await expect.poll(() => p.locator('#remote').evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 20000 }).toBeGreaterThan(0);
  }
});
