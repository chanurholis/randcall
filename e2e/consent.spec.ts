import { test, expect } from '@playwright/test';

test('consent gates camera', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).gum = 0;
    const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (c) => { (window as any).gum++; return g(c); };
  });
  await page.goto('/');
  await expect(page.locator('#start')).toBeDisabled();
  expect(await page.evaluate(() => (window as any).gum)).toBe(0);
  expect(await page.evaluate(() => (document.getElementById('local') as HTMLVideoElement).srcObject)).toBeNull();
  await page.check('#agree');
  await expect(page.locator('#start')).toBeEnabled();
  expect(await page.evaluate(() => (window as any).gum)).toBe(0);
  await page.click('#start');
  await expect.poll(() => page.evaluate(() => (window as any).gum)).toBe(1);
});
