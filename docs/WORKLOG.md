# Worklog

One line per finished task, appended by `/sprint`. Details live in the commit.

- 2026-12-01 T01: npm scaffold, ws dep, node --test smoke test, start/e2e scripts stubbed
- 2026-12-01 T02: node:http server, static web/ with traversal guard, /healthz, tests
- 2026-12-01 T04: Playwright e2e harness, fake camera flags, webServer on PORT 3100
- 2026-12-01 T03: WS /ws signaling, protocol validation, matchId-scoped relay, 16 KiB payload cap
- 2026-12-01 T06: pure Matcher (join/leave/next/disconnect), O(1) ops, no back-to-back rematch
- 2026-12-01 T07: matcher wired into /ws; pairing on join; next/leave/disconnect send ended
- 2026-12-01 T05: web client: consent gate, camera once, P2P call with matchId, ICE buffering, auto re-join
- 2026-12-01 T11: consent enforced (strict === true) tested; e2e proves camera gated by consent
- 2026-12-01 T12: next 1/2s and 4 sockets per salted IP hash; TRUST_PROXY/SALT env
- 2026-12-01 T13: report + auto-ban (3 distinct reporter IP hashes/24h), reports.jsonl, ban on connect/join
- 2026-12-01 T08: Next/Stop, ICE-failure uses next, e2e 3 pages; specs close contexts (socket cap)
- 2026-12-01 T10: lang/country preference, symmetric 10 s fallback via 1 s matcher tick
- 2026-12-01 T09: P2P text chat over DataChannel, textContent only, 500-char cap
- 2026-12-01 T14: admin CLI (reports/ban/unban), bans.jsonl hot-reloaded, malformed lines skipped
- 2026-12-01 T15: per-peer TURN REST credentials (HMAC-SHA1, 1 h TTL) in matched.ice; STUN-only without TURN_SECRET
- 2026-12-01 T17: Prometheus /metrics (online, queued, matches_total, reports_total), JSON logs without PII
- 2026-12-01 T19: ICE failure recovers via leave+join (not rate-limited); e2e proves old next path stuck
- 2026-12-02 T21: tests use temp dataDir; no ./data writes, 0 cancelled over 3 runs
- 2026-12-02 T20: client keeps randomUUID deviceId in localStorage, sent on every join; e2e checks reload
- 2026-12-02 T22: style.css grid layout, body[data-state] screens, e2e layout checks on mobile+desktop
- 2026-12-02 T23: orientation-based ideal camera constraints, remote contain, PiP follows own aspect; controls under video
- 2026-12-02 T24: Report dialog (3 reasons), mic/cam toggles, keys →/N Next, Esc Stop, Enter chat
- 2026-12-02 T25: chat bottom sheet + unread badge on mobile, sidebar on desktop; Esc closes report dialog only
- 2026-12-02 T26: camera-denied help, banned screen, rate_limited status only, Reconnect reuses stream
- 2026-12-09 build: `npm run build` → dist/ for Vercel/Cloudflare Pages; WS_URL env sets the signaling URL (meta ws-url)
- 2026-12-09 deploy: `npm run deploy` ships HEAD to chacha-vm (systemd randcall + Tailscale Funnel)
- 2026-12-09 hardening: HOST env (VM listens on 127.0.0.1 behind Funnel), /metrics local-only; load test 1000 online ≈10% CPU
- 2026-12-10 T34: reports older than 24 h pruned from memory on load and add; file stays append-only
- 2026-12-10 T30: server pings every 20 s, terminates sockets without pong (normal close path)
- 2026-12-10 T31: start() logs an error when SALT is unset; README says SALT is required
- 2026-12-10 T29: Next disabled 2 s after use; rate_limited with no match → leave+join, no stranded client
- 2026-12-10 T32: CSP (frame-ancestors none), nosniff, no-referrer, Permissions-Policy on static pages + vercel.json
- 2026-12-10 T33: signal relay forwards only {t,matchId,data}; 50/s cap per socket, rate_limited once per window
- 2026-12-10 T35: onMatched/onSignal rejections recover (leave+join) if that match is still current
- 2026-12-10 T27: flake no longer reproduces (5x full suite, 20x controls); no code change
- 2026-12-10 T28: e2e banned screen: device-id ban via admin.ts, blocked message, no Reconnect, one socket
