---
name: webrtc
description: WebRTC and signaling rules for randcall's random 1:1 video chat. Use when touching the web client, signaling, matching flow, DataChannel chat or TURN.
---

# WebRTC rules for randcall

**Roles** — only `matched.initiator === true` creates the DataChannel `chat` and the offer; the other side
answers and listens on `ondatachannel`. No perfect-negotiation code needed.

**One RTCPeerConnection per match.** On `next` / `ended` / `failed`:
close the pc, clear remote `video.srcObject`, drop buffered candidates, forget `matchId`.
Keep the local camera stream; ask for `getUserMedia` once per page.

**Stale messages** — every `signal` carries `matchId`; ignore any that is not the current one.

**ICE candidates** — buffer remote candidates until `setRemoteDescription` resolves, then flush.

**Failure** — `connectionState === "failed"` → treat as ended and re-join.
`"disconnected"` can recover: wait 5 s before giving up.

**Media**
- Secure context required: `localhost` or HTTPS.
- Constraints `{ width: 640, height: 480 }` — TURN bandwidth is the main running cost.
- Remote `<video autoplay playsinline>`, local `<video autoplay playsinline muted>` (iOS needs playsinline).

**TURN** — STUN alone fails for a share of users (symmetric NAT); production needs TURN.
coturn `use-auth-secret`: `username = "<unixExpiry>:<random>"`,
`credential = base64(HMAC-SHA1(TURN_SECRET, username))`.
Production: Cloudflare Realtime TURN (`CF_TURN_KEY_ID`/`CF_TURN_KEY_API_TOKEN`), one credential per match from its API (`server/turn.ts`).

**Server** never parses SDP; it relays `signal` only when the sender belongs to that `matchId`.

**E2E tests** — Chromium args `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream`;
assert on the remote video with `await expect.poll(() => video.evaluate(v => v.videoWidth)).toBeGreaterThan(0)`.
