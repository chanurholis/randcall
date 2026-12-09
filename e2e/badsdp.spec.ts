import { test, expect } from '@playwright/test';

test('broken SDP makes the client leave then join', async ({ context: ctx }) => {
  const [bad, good] = [await ctx.newPage(), await ctx.newPage()];
  await bad.addInitScript(() => {
    RTCPeerConnection.prototype.setRemoteDescription = () => Promise.reject(new Error('bad sdp'));
  });
  const sent: string[] = [];
  bad.on('websocket', (ws) => ws.on('framesent', (f) => sent.push(JSON.parse(String(f.payload)).t)));
  for (const p of [bad, good]) { await p.goto('/'); await p.check('#agree'); await p.click('#start'); }
  await expect.poll(() => sent.join(','), { timeout: 30000 }).toMatch(/signal.*leave,join/);
  await expect(bad.locator('#status')).not.toHaveText(/Error|Stopped/);
});
