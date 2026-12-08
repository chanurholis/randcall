# Architecture — randcall

Web app that pairs two random adults (18+) in a 1:1 video call. **Next** drops the current
partner and finds a new one. Media is peer-to-peer; the server only signals and matches.

## Stack (boring on purpose)

| Part | Choice | Why |
|---|---|---|
| Server | Node 24, runs `.ts` directly (type stripping) + `ws` | no build step, one dependency |
| Web | vanilla ES modules in `web/`, served by the server | no bundler until the UI needs one |
| Media | WebRTC P2P, STUN + TURN (coturn) | server never carries video |
| State | in-memory, single instance | Redis only when one instance is not enough (M6) |
| Deploy | Docker compose: app + coturn + caddy (TLS) | `getUserMedia` requires HTTPS |
| Tests | `node --test`; Playwright with fake camera for e2e | every task has an executable check |

Out of scope until asked: mobile apps, accounts/login, paid filters (gender), server-side recording.

## Components

1. **HTTP** — serves `web/`, `GET /healthz`, `GET /metrics` (loopback without `X-Forwarded-For` only, else 404). `HOST` env sets the listen address (unset = all interfaces).
2. **Signaling** (`WS /ws`) — JSON messages below; relays `signal` blindly between the two peers of a match.
3. **Matcher** — pure module: FIFO queue, pair, unpair. Never rematches the same two users back-to-back.
   Optional `lang`/`country` preference: same-preference first, falls back to anyone after 10 s.
4. **Web client** — consent screen → camera preview → queue → call. Buttons: Next, Stop, Report.
   Text chat over RTCDataChannel (P2P, never stored).
5. **Safety** — see below. Required before any public launch.
6. **Ops** — JSON logs (no media, no chat, no raw IP), counters: `online`, `queued`, `matches_total`, `reports_total`.

## Protocol

All messages `{"t": <type>, ...}`. `matchId` is on every match-scoped message; clients and server drop
messages whose `matchId` is not the current one (kills stale signals after Next).

| Dir | t | Fields | Meaning |
|---|---|---|---|
| C→S | `join` | `consent: true`, `lang?`, `country?`, `deviceId?` (≤64 chars) | enter queue (rejected without consent) |
| S→C | `matched` | `matchId`, `initiator`, `ice[]` | paired; `initiator` creates the offer and DataChannel; `ice` includes TURN creds |
| C→S→C | `signal` | `matchId`, `data` | SDP / ICE candidate, relayed as-is |
| C→S | `next` | `matchId` | end match; sender is re-queued |
| S→C | `ended` | `matchId`, `reason` | partner left (`next`/`leave`/`disconnect`/`report`); client re-joins automatically |
| C→S | `report` | `matchId`, `reason` | end match + record report |
| C→S | `leave` | — | leave queue / match |
| S→C | `error` | `code` | `banned`, `rate_limited`, `bad_request` |

Glare is avoided by design: only the initiator offers.

## Safety

- **Age gate + ToS**: client shows 18+ / rules screen; server requires `consent: true` on `join`.
- **Identity for moderation**: `sha256(salt + ip)` plus a random device id kept in `localStorage`. Raw IPs are never stored.
- **Rate limits**: `next` at most 1 per 2 s; max concurrent sockets per IP hash.
- **Reports**: append-only `data/reports.jsonl` `{ts, matchId, reporter, reported, reason}`.
  ≥3 distinct reporters within 24 h → ban 24 h. Banned sockets get `error banned` and are closed.
- **Admin**: `node scripts/admin.ts reports [--since 24h] | ban <identity> [hours≤8760] | unban <identity>`.
  Events append to `data/bans.jsonl` `{ts, action, identity, until?}`; the server picks them up within ~1 s, no restart.
- Later (own task when traffic justifies): client-side NSFW frame classifier, blur-until-clear.

## UI/UX

Goal: one thumb, one obvious action. **Next** is always the biggest button, always in the same place.
Plain CSS in `web/style.css` (grid, `aspect-ratio`, `dvh`, media queries); no framework.

**Screens** are driven by one attribute, `<body data-state>`; CSS shows/hides, JS only sets the state:
`consent` → `searching` → `connecting` → `call` → (`searching` again on Next/ended) · `stopped` · `error`.

**Layout**
| | Mobile / portrait (`max-width: 767px` or `orientation: portrait`) | Desktop / landscape |
|---|---|---|
| Remote video | fills the screen (`100dvh`) | left stage, takes the remaining width |
| Local video | picture-in-picture, top-right, ~28vw | picture-in-picture inside the stage, ~20% |
| Controls | bottom bar under the video (never covers the partner): Stop · **Next** · Report · Mic · Cam | under the stage, same order |
| Chat | toggle → bottom sheet over the video, unread badge | right sidebar 360px, always visible |

**Proportional camera**
- Request `ideal` (never exact) 640×480 for landscape or 480×640 for portrait, picked from the current
  orientation: keeps the 640×480 relay cap and lets phones send portrait frames.
- Remote video `object-fit: contain` on a dark background: the partner is never cropped or stretched,
  whatever their device. Local PiP sizes itself from its own `videoWidth/videoHeight` and is mirrored.

**Ease of use**
- Buttons ≥ 48px, icon + text label; no layout shift between states; status line is `aria-live`.
- Desktop keys: `→`/`N` Next, `Esc` Stop, `Enter` focuses chat.
- Report: one tap → 3 reasons (nudity, harassment, spam) → sends `report`, then searches again.
- Mic/camera toggles set `track.enabled` (nothing renegotiated).
- Plain messages for every failure: camera denied (how to allow it), banned, rate limited,
  disconnected (Reconnect button).

Out of scope until asked: front/back camera switch, drag-to-move PiP, themes, translations.

## TURN

coturn with `use-auth-secret`. Server mints per-match credentials:
`username = "<unixExpiry>:<random>"`, `credential = base64(HMAC-SHA1(TURN_SECRET, username))`, TTL 1 h.
Production uses Cloudflare Realtime TURN instead (`CF_TURN_KEY_ID` + `CF_TURN_KEY_API_TOKEN` set): per match the server
POSTs `{ttl: 14400}` to `rtc.live.cloudflare.com/v1/turn/keys/<id>/credentials/generate-ice-servers` (3 s timeout) and
sends the returned `iceServers` to both peers in `matched.ice`; on failure it logs and falls back to the STUN/coturn list.
Cloudflare bills $0.05/GB relayed.
Cap video at 640×480 to keep relay bandwidth (the main running cost) down.

## Scale path

One Node instance handles thousands of idle sockets; matching is O(1) per op. When >1 instance is
needed: Redis list for the queue, Redis pub/sub to relay `signal` across instances, sticky sessions not required.
