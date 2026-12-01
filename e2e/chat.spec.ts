import { test, expect } from '@playwright/test';

test('chat message typed on A appears on B', async ({ context: ctx }) => {
  const [a, b] = [await ctx.newPage(), await ctx.newPage()];
  for (const p of [a, b]) {
    await p.goto('/');
    await p.check('#agree');
    await p.click('#start');
  }
  await expect(a.locator('#msg')).toBeVisible({ timeout: 30000 });
  await expect(b.locator('#msg')).toBeVisible({ timeout: 30000 });
  await a.fill('#msg', '<b>hello</b>');
  await a.press('#msg', 'Enter');
  await expect(b.locator('#log')).toHaveText('Stranger: <b>hello</b>');
  await expect(a.locator('#log')).toHaveText('You: <b>hello</b>');
});
