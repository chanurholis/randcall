// Static build for Vercel / Cloudflare Pages: copies web/ to dist/.
// The signaling server (server/index.ts) cannot run there; set WS_URL to where it is hosted, e.g. wss://signal.example.com/ws
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const url = process.env.WS_URL ?? '';
if (url && !/^wss?:\/\//.test(url)) throw new Error(`WS_URL must start with ws:// or wss://, got "${url}"`);
if (!url) console.warn('WS_URL not set: the page will connect to /ws on its own host');
rmSync('dist', { recursive: true, force: true });
cpSync('web', 'dist', { recursive: true });
const html = readFileSync('dist/index.html', 'utf8');
writeFileSync('dist/index.html', html.replace('<meta name="ws-url" content="">', `<meta name="ws-url" content="${url.replace(/"/g, '&quot;')}">`));
console.log(`dist/ ready${url ? ` (WS_URL=${url})` : ''}`);
