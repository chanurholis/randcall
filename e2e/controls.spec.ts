import { test, expect, type Page } from '@playwright/test';

const live = (p: Page) => p.locator('#remote').evaluate((v: HTMLVideoElement) => v.videoWidth > 0 && !v.paused);

test('report ends partner call and re-searches; mic/cam toggle', async ({ context: ctx }) => {
  const [a, b] = [await ctx.newPage(), await ctx.newPage()];
  const ended: string[] = [];
  b.on('websocket', (ws) => ws.on('framereceived', (f) => { const m = JSON.parse(String(f.payload)); if (m.t === 'ended') ended.push(m.reason); }));
  for (const p of [a, b]) { await p.goto('/'); await p.check('#agree'); await p.click('#start'); }
  await expect.poll(() => live(a), { timeout: 30000 }).toBe(true);
  await expect.poll(() => live(b), { timeout: 30000 }).toBe(true);

  // toggles
  const enabled = (k: 'getAudioTracks' | 'getVideoTracks') => a.evaluate((k) => (document.getElementById('local') as any).srcObject[k]()[0].enabled, k);
  await a.click('#mic'); expect(await enabled('getAudioTracks')).toBe(false);
  await expect(a.locator('#mic')).toHaveAttribute('aria-pressed', 'false');
  await a.click('#mic'); expect(await enabled('getAudioTracks')).toBe(true);
  await a.click('#cam'); expect(await enabled('getVideoTracks')).toBe(false);
  await a.click('#cam'); expect(await enabled('getVideoTracks')).toBe(true);

  // report
  await a.click('#report');
  await expect(a.locator('[data-reason=nudity]')).toBeFocused();
  await a.keyboard.press('Escape');
  await expect(a.locator('#reasons')).toBeHidden();
  await expect(a.locator('#report')).toBeFocused();
  await expect(a.locator('body')).toHaveAttribute('data-state', 'call'); // Esc did not Stop
  await a.click('#report');
  await a.click('[data-reason=spam]');
  await expect.poll(() => ended, { timeout: 30000 }).toContain('report');
  await expect(a.locator('#status')).toHaveText('Looking for someone...');
  await expect(a.locator('body')).toHaveAttribute('data-state', 'searching');
});

test('ArrowRight triggers Next', async ({ context: ctx }) => {
  const [a, b] = [await ctx.newPage(), await ctx.newPage()];
  const ended: string[] = [];
  b.on('websocket', (ws) => ws.on('framereceived', (f) => { const m = JSON.parse(String(f.payload)); if (m.t === 'ended') ended.push(m.reason); }));
  for (const p of [a, b]) { await p.goto('/'); await p.check('#agree'); await p.click('#start'); }
  await expect.poll(() => live(a), { timeout: 30000 }).toBe(true);
  await a.keyboard.press('ArrowRight');
  await expect.poll(() => ended, { timeout: 30000 }).toContain('next');
});
