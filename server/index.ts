import http from 'node:http';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import { parse } from './protocol.ts';
import { Matcher, type Pref } from './matcher.ts';
import { SocketLimiter, NextLimiter, ipHash, clientIp } from './limits.ts';
import { iceServers } from './turn.ts';
import { log } from './log.ts';
import { Reports, identity, type Identity } from './safety.ts';

export type Opts = { dataDir?: string; now?: () => number; heartbeatMs?: number };

const WEB = fileURLToPath(new URL('../web/', import.meta.url));
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
};

const isLoopback = (a?: string) => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';

const wsOrigin = (() => { try { return process.env.WS_URL ? new URL(process.env.WS_URL).origin.replace(/^http/, 'ws') : ''; } catch { return ''; } })();
const SECURITY_HEADERS = {
  'content-security-policy': `default-src 'self'; connect-src 'self'${wsOrigin ? ' ' + wsOrigin : ''}; media-src 'self' blob:; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(self), microphone=(self)',
};

const SIGNALS_PER_SEC = 50;

export function createServer(opts: Opts = {}): http.Server {
  let metrics = () => '';
  // TLS_CERT/TLS_KEY → HTTPS (getUserMedia needs a secure origin when opened from another LAN device)
  const { TLS_CERT, TLS_KEY } = process.env;
  const server = TLS_CERT && TLS_KEY ? https.createServer({ cert: readFileSync(TLS_CERT), key: readFileSync(TLS_KEY) }) : http.createServer();
  server.on('request', async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
      if (path === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }).end('ok'); return; }
      if (path === '/metrics' && !(isLoopback(req.socket.remoteAddress) && !req.headers['x-forwarded-for'])) { res.writeHead(404).end('not found'); return; } // local scrapes only, never via a proxy
      if (path === '/metrics') { res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4' }).end(metrics()); return; }
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
      const file = normalize(join(WEB, path === '/' ? 'index.html' : path));
      if (!file.startsWith(WEB.endsWith(sep) ? WEB : WEB + sep)) { res.writeHead(403).end(); return; }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...SECURITY_HEADERS }).end(body);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') log('error', 'http error', { err: String(e) });
      res.writeHead(404).end('not found');
    }
  });
  metrics = attachSignaling(server, new Reports(opts.dataDir, opts.now), opts.now, opts.heartbeatMs);
  return server;
}

function attachSignaling(server: http.Server, reports: Reports, now: () => number = Date.now, heartbeatMs = 20_000): () => string {
  let matches = 0, reported = 0;
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  const matcher = new Matcher();
  const prefs = new Map<string, Pref>();
  const sockLimit = new SocketLimiter();
  const nextLimit = new NextLimiter();
  const socks = new Map<string, WebSocket>();
  const idents = new Map<string, Identity>(); // socket id -> moderation identity
  const matchIds = new Map<string, string>(); // socket id -> current matchId
  const timer = setInterval(() => matcher.tick().forEach(matched), 1000).unref(); // fallback expiry
  const alive = new WeakSet<WebSocket>();
  const beat = setInterval(() => wss.clients.forEach((c) => {
    if (!alive.has(c)) return c.terminate(); // no pong since last ping -> normal close path
    alive.delete(c); c.ping();
  }), heartbeatMs).unref();
  server.on('close', () => { clearInterval(timer); clearInterval(beat); });
  const send = (ws: WebSocket | undefined, m: object) => ws?.readyState === 1 && ws.send(JSON.stringify(m));
  const matched = ([a, b]: [string, string]) => { // a = earlier waiter = initiator
    const matchId = randomUUID();
    matchIds.set(a, matchId).set(b, matchId);
    matches++; log('info', 'match created', { matchId });
    send(socks.get(a), { t: 'matched', matchId, initiator: true, ice: iceServers(process.env, now) });
    send(socks.get(b), { t: 'matched', matchId, initiator: false, ice: iceServers(process.env, now) });
  };
  const ended = (id: string | null, matchId: string | undefined, reason: string) => {
    if (id === null) return;
    matchIds.delete(id);
    send(socks.get(id), { t: 'ended', matchId, reason });
  };
  wss.on('connection', (ws, req) => {
    alive.add(ws); ws.on('pong', () => alive.add(ws));
    const h = ipHash(clientIp(req.socket.remoteAddress, req.headers['x-forwarded-for']));
    if (reports.banned([h])) { send(ws, { t: 'error', code: 'banned' }); ws.close(); return; }
    if (!sockLimit.acquire(h)) { send(ws, { t: 'error', code: 'rate_limited' }); ws.close(); return; }
    const id = randomUUID();
    socks.set(id, ws); idents.set(id, [h]);
    ws.on('error', (e) => log('error', 'ws error', { err: e.message })); // e.g. oversized message: ws closes with 1009
    let sigStart = 0, sigCount = 0, sigWarned = false;
    ws.on('message', (raw) => {
      const m = parse(String(raw));
      if (!m) { send(ws, { t: 'error', code: 'bad_request' }); return; }
      const mid = matchIds.get(id);
      if (m.t === 'join') {
        if (typeof m.deviceId === 'string' && m.deviceId.length <= 64) idents.set(id, identity(h, m.deviceId));
        if (reports.banned(idents.get(id)!)) { send(ws, { t: 'error', code: 'banned' }); ws.close(); return; }
        prefs.set(id, { lang: m.lang?.toLowerCase(), country: m.country?.toUpperCase() });
        const p = matcher.join(id, prefs.get(id)); if (p) matched(p);
      } else if (m.t === 'report' && m.matchId === mid) {
        const partner = matcher.partnerOf(id)!;
        reports.add(mid, idents.get(id)!, idents.get(partner)!, m.reason);
        reported++; log('info', 'report', { matchId: mid, reasonLength: m.reason.length });
        matchIds.delete(id);
        ended(matcher.leave(id), mid, 'report');
        const pi = idents.get(partner)!;
        if (reports.banned(pi)) { log('info', 'ban', { matchId: mid }); send(socks.get(partner), { t: 'error', code: 'banned' }); socks.get(partner)?.close(); }
      } else if (m.t === 'leave') { matchIds.delete(id); ended(matcher.leave(id), mid, 'leave'); }
      else if (m.t === 'next' && !nextLimit.allow(id)) send(ws, { t: 'error', code: 'rate_limited' });
      else if (m.t === 'next' && m.matchId === mid) {
        matchIds.delete(id);
        const { left, pair } = matcher.next(id, prefs.get(id));
        ended(left, mid, 'next');
        if (pair) matched(pair);
      } else if (m.t === 'signal' && m.matchId === mid) {
        const t = Date.now();
        if (t - sigStart >= 1000) { sigStart = t; sigCount = 0; sigWarned = false; }
        if (++sigCount <= SIGNALS_PER_SEC) send(socks.get(matcher.partnerOf(id) ?? ''), { t: 'signal', matchId: m.matchId, data: m.data });
        else if (!sigWarned) { sigWarned = true; send(ws, { t: 'error', code: 'rate_limited' }); }
      }
    });
    ws.on('close', () => {
      sockLimit.release(h); nextLimit.forget(id); prefs.delete(id);
      const mid = matchIds.get(id);
      socks.delete(id); matchIds.delete(id); idents.delete(id);
      ended(matcher.disconnect(id), mid, 'disconnect');
    });
  });
  const g = (n: string, v: number, t = 'gauge') => `# TYPE ${n} ${t}\n${n} ${v}\n`;
  return () => g('online', socks.size) + g('queued', matcher.queued) + g('matches_total', matches, 'counter') + g('reports_total', reported, 'counter');
}

export function start(port = Number(process.env.PORT ?? 3000), opts: Opts = {}, logger = log): Promise<http.Server> {
  if (!process.env.SALT) logger('error', 'SALT is unset: ip hashes and IP bans reset on every restart');
  return new Promise((resolve) => { const s = createServer(opts).listen(port, process.env.HOST, () => { log('info', 'server start', { port }); resolve(s); }); });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await start();
