import { test, expect } from '@playwright/test';

test('fake camera is available on /', async ({ page }) => {
  const res = await page.goto('/');
  expect(res?.ok()).toBe(true);
  const kinds = await page.evaluate(async () => {
    const s = await navigator.mediaDevices.getUserMedia({ video: true });
    return s.getTracks().map((t) => t.kind);
  });
  expect(kinds).toEqual(['video']);
});
