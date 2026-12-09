import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

test('banned device sees the blocked message, no Reconnect, no reconnect attempt', async ({ page }) => {
  const dev = 'e2e-banned-' + Date.now();
  const identity = 'd:' + createHash('sha256').update(dev).digest('hex');
  execFileSync('node', ['scripts/admin.ts', 'ban', identity, '1'], { env: { ...process.env, DATA_DIR: 'test-results/e2e-data' } });
  try {
    await page.waitForTimeout(1500); // server re-reads bans.jsonl within ~1 s
    let sockets = 0;
    page.on('websocket', () => sockets++);
    await page.addInitScript((d) => { localStorage.deviceId = d; }, dev);
    await page.goto('/');
    await page.check('#agree'); await page.click('#start');
    await expect(page.locator('#status')).toContainText('temporarily blocked');
    await expect(page.locator('body')).toHaveAttribute('data-state', 'error');
    await expect(page.locator('#again')).toBeHidden();
    await page.waitForTimeout(3000);
    expect(sockets).toBe(1);
    await expect(page.locator('#again')).toBeHidden();
  } finally {
    execFileSync('node', ['scripts/admin.ts', 'unban', identity], { env: { ...process.env, DATA_DIR: 'test-results/e2e-data' } });
  }
});
