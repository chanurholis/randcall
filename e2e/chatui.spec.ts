import { test, expect } from '@playwright/test';

const start = async (ctx: any) => {
  const [a, b] = [await ctx.newPage(), await ctx.newPage()];
  for (const p of [a, b]) { await p.goto('/'); await p.check('#agree'); await p.click('#start'); }
  for (const p of [a, b]) await expect(p.locator('#chat')).not.toHaveAttribute('hidden', '', { timeout: 30000 });
  return [a, b];
};
const inView = (p: any, sel: string) => p.locator(sel).evaluate((e: HTMLElement) => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('badge, sheet, send', async ({ context }) => {
    const [a, b] = await start(context);
    await expect(b.locator('#msg')).toBeHidden(); // sheet closed
    await a.click('#chatbtn');
    await a.fill('#msg', 'hi');
    await a.press('#msg', 'Enter');
    await expect(b.locator('#badge')).toHaveText('1');
    await b.click('#chatbtn');
    await expect(b.locator('#badge')).toBeHidden();
    await expect(b.locator('#log')).toHaveText('Stranger: hi');
    expect(await inView(b, '#msg')).toBe(true);
    await b.fill('#msg', 'yo');
    await b.click('#chat button');
    await expect(a.locator('#log')).toContainText('Stranger: yo');
    // controls: no label clipped
    expect(await b.evaluate(() => [...document.querySelectorAll('#controls button')].every((x) => !x.clientWidth || x.scrollWidth <= x.clientWidth))).toBe(true);
  });
});

test.describe('desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test('chat sidebar visible without toggle', async ({ context }) => {
    const [a] = await start(context);
    await expect(a.locator('#msg')).toBeVisible();
    await expect(a.locator('#chatbtn')).toBeHidden();
  });
});
