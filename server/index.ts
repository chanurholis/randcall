import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import { parse } from './protocol.ts';
import { Matcher } from './matcher.ts';
import { SocketLimiter, NextLimiter, ipHash, clientIp } from './limits.ts';

const WEB = fileURLToPath(new URL('../web/', import.meta.url));
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
};

export function createServer(): http.Server {
  const server = http.createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
      if (path === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }).end('ok'); return; }
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
      const file = normalize(join(WEB, path === '/' ? 'index.html' : path));
      if (!file.startsWith(WEB.endsWith(sep) ? WEB : WEB + sep)) { res.writeHead(403).end(); return; }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  attachSignaling(server);
  return server;
}

function attachSignaling(server: http.Server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  const matcher = new Matcher();
  const sockLimit = new SocketLimiter();
  const nextLimit = new NextLimiter();
  const socks = new Map<string, WebSocket>();
  const matchIds = new Map<string, string>(); // socket id -> current matchId
  const send = (ws: WebSocket | undefined, m: object) => ws?.readyState === 1 && ws.send(JSON.stringify(m));
  const matched = ([a, b]: [string, string]) => { // a = earlier waiter = initiator
    const matchId = randomUUID();
    matchIds.set(a, matchId).set(b, matchId);
    send(socks.get(a), { t: 'matched', matchId, initiator: true, ice: [] });
    send(socks.get(b), { t: 'matched', matchId, initiator: false, ice: [] });
  };
  const ended = (id: string | null, matchId: string | undefined, reason: string) => {
    if (id === null) return;
    matchIds.delete(id);
    send(socks.get(id), { t: 'ended', matchId, reason });
  };
  wss.on('connection', (ws, req) => {
    const h = ipHash(clientIp(req.socket.remoteAddress, req.headers['x-forwarded-for']));
    if (!sockLimit.acquire(h)) { send(ws, { t: 'error', code: 'rate_limited' }); ws.close(); return; }
    const id = randomUUID();
    socks.set(id, ws);
    ws.on('error', () => {}); // e.g. oversized message: ws closes with 1009
    ws.on('message', (raw) => {
      const m = parse(String(raw));
      if (!m) { send(ws, { t: 'error', code: 'bad_request' }); return; }
      const mid = matchIds.get(id);
      if (m.t === 'join') { const p = matcher.join(id); if (p) matched(p); }
      else if (m.t === 'leave') { matchIds.delete(id); ended(matcher.leave(id), mid, 'leave'); }
      else if (m.t === 'next' && !nextLimit.allow(id)) send(ws, { t: 'error', code: 'rate_limited' });
      else if (m.t === 'next' && m.matchId === mid) {
        matchIds.delete(id);
        const { left, pair } = matcher.next(id);
        ended(left, mid, 'next');
        if (pair) matched(pair);
      } else if (m.t === 'signal' && m.matchId === mid) {
        send(socks.get(matcher.partnerOf(id) ?? ''), m);
      }
    });
    ws.on('close', () => {
      sockLimit.release(h); nextLimit.forget(id);
      const mid = matchIds.get(id);
      socks.delete(id); matchIds.delete(id);
      ended(matcher.disconnect(id), mid, 'disconnect');
    });
  });
}

export function start(port = Number(process.env.PORT ?? 3000)): Promise<http.Server> {
  return new Promise((resolve) => { const s = createServer().listen(port, () => resolve(s)); });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await start();
