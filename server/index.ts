import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import { parse } from './protocol.ts';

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

// Temporary pairing (T06/T07 replace with matcher): first two sockets are matched, rest idle.
function attachSignaling(server: http.Server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  const peers = new Map<WebSocket, { matchId: string; other: WebSocket }>();
  let waiting: WebSocket | null = null;
  wss.on('connection', (ws) => {
    if (!waiting) waiting = ws;
    else {
      const matchId = randomUUID(), other = waiting;
      waiting = null;
      peers.set(ws, { matchId, other }); peers.set(other, { matchId, other: ws });
      other.send(JSON.stringify({ t: 'matched', matchId, initiator: true, ice: [] }));
      ws.send(JSON.stringify({ t: 'matched', matchId, initiator: false, ice: [] }));
    }
    ws.on('error', () => {}); // e.g. oversized message: ws closes with 1009
    ws.on('message', (raw) => {
      const m = parse(String(raw));
      if (!m) { ws.send(JSON.stringify({ t: 'error', code: 'bad_request' })); return; }
      const p = peers.get(ws);
      if (m.t === 'signal' && p && m.matchId === p.matchId) p.other.send(JSON.stringify(m));
    });
    ws.on('close', () => { if (waiting === ws) waiting = null; peers.delete(ws); });
  });
}

export function start(port = Number(process.env.PORT ?? 3000)): Promise<http.Server> {
  return new Promise((resolve) => { const s = createServer().listen(port, () => resolve(s)); });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await start();
