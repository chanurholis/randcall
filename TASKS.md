# Tasks

Status: `[ ]` todo · `[~]` doing · `[x]` done · `[!]` blocked. Change status only via `scripts/tasks.py set`.
Each task: `area` (server | web | rtc | safety | ops) and `done-when` (an executable check).

## M0 Foundation
- [x] T01 Scaffold npm project
  - area: ops
  - do: package.json (type module, engines node>=24, dep `ws`), scripts test/start/e2e, .gitignore, one smoke test
  - done-when: `npm test` exits 0
- [x] T02 HTTP server: static web/ + GET /healthz (deps: T01)
  - area: server
  - done-when: `npm test` includes a test that /healthz returns 200 and / serves web/index.html

## M1 One-to-one call
- [x] T03 WS signaling: protocol module + relay `signal` within a match (deps: T02)
  - area: server
  - do: server/protocol.ts validates messages; temporary pairing = first two sockets
  - done-when: `npm test` integration test with 2 ws clients, signal relayed, foreign matchId dropped
- [x] T04 Playwright e2e harness with fake camera (deps: T02)
  - area: ops
  - done-when: `npm run e2e` opens / in chromium with fake media flags and passes a trivial test
- [x] T05 Web client: consent, preview, peer connection, matched/signal/ended (deps: T03, T04)
  - area: rtc
  - done-when: `npm run e2e` two pages both see remote video (videoWidth > 0)

## M2 Random matching
- [x] T06 Matcher module: queue, pair, unpair, no back-to-back rematch (deps: T01)
  - area: server
  - done-when: `npm test` unit tests cover pair, next, leave, disconnect, no-rematch
- [x] T07 Wire matcher into signaling: join/next/leave/ended (deps: T03, T06)
  - area: server
  - done-when: `npm test` integration test with 3 clients: A next → A and C matched, B re-queued
- [x] T08 Client Next/Stop + auto re-join on ended + cleanup (deps: T05, T07)
  - area: rtc
  - done-when: `npm run e2e` 3 pages: after Next every page ends up in a live call or queued, no stale video
  - note: e2e must also assert Stop → partner gets ended reason leave (no WS-level leave test since T07)
  - note: bug from T05: on ICE failed/disconnected client re-sends join while server still pairs it (join is no-op when paired → stuck). Send next {matchId} instead; e2e covers it

## M3 Chat and preferences
- [x] T09 Text chat over RTCDataChannel (deps: T08)
  - area: rtc
  - done-when: `npm run e2e` message typed on page A appears on page B
- [x] T10 lang/country preference with 10 s fallback (deps: T07)
  - area: server
  - done-when: `npm test` unit tests for preferred match and fallback (fake timers)

- [x] T19 Client recovers from ICE failure without hitting next rate limit (deps: T08, T12)
  - area: rtc
  - do: on ICE failed/disconnected send `leave` then `join` (not rate-limited) instead of `next`
  - done-when: `npm run e2e` simulated ICE failure right after Next ends with the page live or queued, no manual Stop

## M4 Safety (required before public launch)
- [x] T11 Age gate + ToS; server rejects join without consent (deps: T07)
  - area: safety
  - done-when: `npm test` join without consent → error bad_request; e2e consent screen gates camera
- [x] T12 Rate limits: next 1/2s, sockets per IP hash (deps: T07)
  - area: safety
  - done-when: `npm test` unit tests for both limits
- [x] T13 Report + auto-ban (deps: T07)
  - area: safety
  - do: reports.jsonl, ≥3 distinct reporters/24h → 24h ban, hashed IP + device id
  - done-when: `npm test` covers report recording, ban threshold, banned socket closed
- [x] T14 Admin CLI: list reports, ban, unban (deps: T13)
  - area: safety
  - done-when: `npm test` covers the CLI on a temp data dir

- [x] T20 Client sends persistent deviceId on join (deps: T08, T13)
  - area: safety
  - do: random id in localStorage, sent as `join.deviceId`
  - done-when: `npm run e2e` join frame carries the same deviceId after reload

## M5 Production
- [x] T15 TURN credentials in `matched.ice` (deps: T07)
  - area: rtc
  - done-when: `npm test` checks HMAC credential against a known vector
- [!] T16 Dockerfile + compose (app, coturn, caddy) (deps: T15)
  - area: ops
  - done-when: `docker compose config -q` exits 0 and `docker build .` succeeds
  - note: docker not installed on this machine; done-when needs docker
  - note: deferred by user 2026-12-02 (no Docker yet)
- [x] T17 Metrics + JSON logs (deps: T07)
  - area: ops
  - done-when: `npm test` /metrics exposes online, queued, matches_total, reports_total

- [x] T21 Fix metrics test timeout; tests never write to ./data (deps: T17)
  - area: ops
  - done-when: `npm test` 0 fail and 0 cancelled, 3 runs in a row; no ./data created by tests

## M6 Scale (only when one instance is not enough)
- [!] T18 Redis queue + pub/sub signal relay across instances (deps: T07, T16)
  - area: server
  - done-when: `npm test` integration test with 2 server instances sharing one Redis
  - note: deferred by user 2026-12-02 (only when one instance is not enough)

## M7 UI/UX (responsive mobile + desktop; see ARCHITECTURE.md "UI/UX")
Shared e2e viewports: mobile 390×844 (`isMobile`, `hasTouch`) and desktop 1280×800. Tasks touch the same
web files, so they run in order (deps chain). Existing e2e selectors (#start, #next, #stop, #msg…) stay.
- [x] T22 Layout shell: style.css, body[data-state] screens, consent screen (deps: T20)
  - area: web
  - do: web/style.css; JS sets body data-state (consent|searching|connecting|call|stopped|error) instead of toggling hidden
  - done-when: `npm run e2e` new spec, both viewports, each state: no horizontal scroll, every visible button ≥44px tall and inside the viewport; all old specs pass
- [x] T23 Proportional camera: orientation-based ideal constraints, remote contain, local PiP (deps: T22)
  - area: rtc
  - done-when: `npm run e2e` both viewports in call: remote video has object-fit contain and sits fully in the viewport above the controls; local PiP box aspect within 3% of its videoWidth/videoHeight; mobile track settings are portrait (height > width)
- [x] T24 Controls: Report with 3 reasons, mic/cam toggles, desktop keys (deps: T23)
  - area: web
  - done-when: `npm run e2e` A reports → B gets ended reason report and A is searching again; mic/cam toggles flip track.enabled; `→` triggers Next on desktop
- [x] T25 Chat: bottom sheet + unread badge on mobile, sidebar on desktop (deps: T24)
  - area: web
  - done-when: `npm run e2e` mobile: badge appears on incoming message, open sheet, send, input stays in viewport; desktop: chat visible without a toggle; chat.spec passes
- [x] T26 Status and error screens: camera denied help, banned, rate limited, Reconnect (deps: T25)
  - area: web
  - done-when: `npm run e2e` camera permission denied → help text shown; server socket closed → Reconnect button rejoins; status element has aria-live

## M8 Hardening (leftovers from M7)
- [x] T29 Rate-limited Next must not strand the client (deps: T26)
  - area: web
  - do: today the client cleans up and shows searching while the server rejected `next` (still paired, not queued) and later `ended` is ignored. Disable Next for NEXT_INTERVAL after use, and if `rate_limited` arrives with no current match, recover with leave+join
  - done-when: `npm run e2e` pressing Next twice within 2 s leaves the client queued again: it gets matched to a third page
- [x] T30 WebSocket heartbeat: terminate sockets that stop answering pings (deps: T07)
  - area: server
  - do: ping every 20 s (Opts.heartbeatMs for tests); a socket without a pong since the last ping is terminated, which runs the normal close path
  - done-when: `npm test` a client with autoPong off is closed and its partner gets `ended` reason `disconnect`; a normal client stays open
- [x] T31 Warn loudly when SALT is unset (deps: T12)
  - area: safety
  - do: at start, log an error line that ip hashes and IP bans reset on restart without SALT; README deploy notes say SALT is required
  - done-when: `npm test` start() without SALT logs the warning, with SALT does not
- [x] T32 Security headers on served pages (deps: T02)
  - area: server
  - do: CSP (self only; connect-src also allows the ws-url origin if set), X-Content-Type-Options nosniff, Referrer-Policy no-referrer, Permissions-Policy camera/microphone self, frame-ancestors none; same headers in vercel.json
  - done-when: `npm test` GET / carries the headers; `npm run e2e` all specs still pass (no CSP violations)
- [x] T33 Signal relay: forward only known fields, cap rate (deps: T03)
  - area: server
  - do: relay `{t, matchId, data}` only; more than 50 signals/s per socket → drop and send `rate_limited` once
  - done-when: `npm test` extra fields are not relayed; a flood of 200 signals relays at most the cap; protocol table updated
- [x] T34 Reports: keep only the last 24 h in memory (deps: T13)
  - area: safety
  - do: prune records older than DAY_MS on load and on add (file stays append-only); ban semantics unchanged
  - done-when: `npm test` old records are not counted and memory holds only recent ones; existing report/admin tests pass
- [x] T35 Client recovers when SDP/ICE handling throws (deps: T26)
  - area: rtc
  - do: onMatched/onSignal rejections → recover() (leave + join) instead of an unhandled rejection
  - done-when: `npm run e2e` a page fed a broken SDP for its matchId sends leave then join
- [x] T27 Find and fix the intermittent e2e failure "ArrowRight triggers Next" (deps: T26, T29, T30)
  - area: ops
  - do: reproduce (repeat runs), find the real cause (cross-spec leftover peer, socket cap, timing), fix the cause not the timeout
  - done-when: `npm run e2e -- --repeat-each=5` 0 failures; cause named in the commit message
  - note: stopped by user 2026-12-02; partial work left in working tree
  - note: stopped by user 2026-12-04
  - note: not reproduced after T29/T30 (95/95, 40/40)
- [x] T28 e2e for the banned screen (deps: T27)
  - area: safety
  - done-when: `npm run e2e` a banned client (via `node scripts/admin.ts ban` on the e2e data dir) sees the blocked message, no Reconnect, and no reconnect attempt
