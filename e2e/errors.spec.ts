import { test, expect } from '@playwright/test';

test('camera denied shows help', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await page.goto('/');
  await page.check('#agree');
  await page.click('#start');
  await expect(page.locator('#status')).toContainText('site settings');
  await expect(page.locator('body')).toHaveAttribute('data-state', 'consent');
  await expect(page.locator('#status')).toHaveAttribute('aria-live', 'polite');
});

test('closed socket shows Reconnect, which rejoins without a second getUserMedia', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).gum = 0;
    const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (c) => { (window as any).gum++; return g(c); };
  });
  const conns: any[] = [];
  await page.routeWebSocket(/\/ws$/, (ws) => { ws.connectToServer(); conns.push(ws); });
  await page.goto('/');
  await page.check('#agree');
  await page.click('#start');
  await expect(page.locator('body')).toHaveAttribute('data-state', 'searching');
  await expect.poll(() => conns.length).toBe(1);
  await conns[0].close();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'error');
  await expect(page.locator('#again')).toHaveText('Reconnect');
  await page.click('#again');
  await expect.poll(() => conns.length).toBe(2);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'searching');
  await expect(page.locator('#status')).toHaveText('Looking for someone...');
  expect(await page.evaluate(() => (window as any).gum)).toBe(1);
});
