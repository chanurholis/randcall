import { test, expect } from '@playwright/test';

const views = {
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false },
};

for (const [name, opts] of Object.entries(views)) {
  test.describe(name, () => {
    test.use(opts);
    test('every state fits the viewport', async ({ context, page }) => {
      const other = await context.newPage(); // partner so a call can form
      const check = async (state: string) => {
        await expect(page.locator('body')).toHaveAttribute('data-state', state, { timeout: 30000 });
        const r = await page.evaluate(() => {
          const d = document.documentElement, w = innerWidth, h = innerHeight;
          const bad: string[] = [];
          for (const b of document.querySelectorAll('button')) {
            const x = b.getBoundingClientRect();
            if (!x.width) continue; // not displayed
            if (x.height < 44 || x.left < 0 || x.top < 0 || x.right > w || x.bottom > h) bad.push(`${b.id}:${JSON.stringify(x)}`);
          }
          return { hscroll: d.scrollWidth > w || document.body.scrollWidth > w, bad };
        });
        expect(r, state).toEqual({ hscroll: false, bad: [] });
      };
      // hold server signal frames so the page deterministically sits in 'connecting'
      let held: string[] = [], holding = true, flush = () => {};
      await page.routeWebSocket(/\/ws$/, (ws) => {
        const srv = ws.connectToServer();
        flush = () => { holding = false; held.splice(0).forEach((m) => ws.send(m)); };
        srv.onMessage((m) => (holding && JSON.parse(String(m)).t === 'signal' ? held.push(String(m)) : ws.send(m)));
      });
      const release = () => flush();
      await page.goto('/');
      await check('consent');
      await page.check('#agree');
      await page.click('#start');
      await check('searching');
      await other.goto('/'); await other.check('#agree'); await other.click('#start');
      await check('connecting'); // signaling is held, so page stays here
      release();
      await check('call');
      const m = await page.evaluate(() => {
        const r = (id: string) => document.getElementById(id)!;
        const rv = r('remote') as HTMLVideoElement, lv = r('local') as HTMLVideoElement;
        const rb = rv.getBoundingClientRect(), lb = lv.getBoundingClientRect(), cb = r('controls').getBoundingClientRect();
        const t = (lv.srcObject as MediaStream).getVideoTracks()[0].getSettings();
        return { fit: getComputedStyle(rv).objectFit, inView: rb.left >= 0 && rb.top >= 0 && rb.right <= innerWidth && rb.bottom <= cb.top + 1,
          pip: lb.width / lb.height, vid: lv.videoWidth / lv.videoHeight, tw: t.width!, th: t.height! };
      });
      expect(m.fit).toBe('contain');
      expect(m.inView).toBe(true);
      expect(Math.abs(m.pip / m.vid - 1)).toBeLessThan(0.03);
      if (opts.isMobile) expect(m.th).toBeGreaterThan(m.tw);
      await page.click('#stop');
      await check('stopped');
      await page.close();
      await other.close();
    });
    test('error state', async ({ page }) => {
      await page.goto('/'); await page.check('#agree');
      await page.route('**/ws', (r) => r.abort());
      await page.evaluate(() => { WebSocket = class { constructor() { setTimeout(() => (this as any).onclose?.(), 50); } send() {} close() {} } as any; });
      await page.click('#start');
      await expect(page.locator('body')).toHaveAttribute('data-state', 'error');
      const b = await page.locator('#again').boundingBox();
      expect(b!.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  });
}
