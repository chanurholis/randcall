# randcall

Layanan video call acak 1:1 (seperti OmeTV) untuk 18+, dibangun lewat loop agentic Claude Code.

## Struktur

```
CLAUDE.md                     aturan singkat, dimuat tiap giliran (sengaja pendek)
TASKS.md                      backlog + status (M0–M6, T01–T18)
docs/ARCHITECTURE.md          rancangan sistem, protokol, safety, TURN, jalur scale
docs/WORKLOG.md               1 baris per task selesai
scripts/tasks.py              tracker: status | next | set | selftest
.claude/skills/sprint/        orkestrator loop (/sprint)
.claude/skills/webrtc/        pengetahuan domain WebRTC, dimuat hanya saat perlu
.claude/agents/implementer.md Sonnet — mengerjakan 1 task
.claude/agents/verifier.md    Haiku (Sonnet untuk safety) — menjalankan cek + review diff
.claude/settings.json         izin perintah rutin + hook SessionStart (tampilkan status)
```

## Cara pakai

```bash
cd randcall && claude
```

Di dalam Claude Code:

| Perintah | Hasil |
|---|---|
| `/sprint` | kerjakan 1 task berikutnya: pilih → implement → verifikasi → commit |
| `/sprint 3` | sampai 3 task; task beda area boleh paralel (worktree) |
| `/sprint T13` | kerjakan task tertentu |
| `/loop /sprint 1` | jalan otomatis terus sampai tak ada task siap / semua terblokir |

Cek progres kapan saja tanpa token:

```bash
python3 scripts/tasks.py status
```

## Alur loop

```mermaid
flowchart LR
  P[tasks.py next] --> C[set ~] --> I[implementer<br/>Sonnet] --> V[verifier<br/>Haiku]
  V -- PASS --> D[set x + worklog + commit] --> P
  V -- FAIL ≤2x --> I
  V -- masih FAIL / BLOCKED --> B[stash + set !] --> P
```

## Kenapa hemat token

1. **CLAUDE.md ±30 baris** — dimuat di setiap giliran, jadi isinya hanya aturan. Pengetahuan
   (arsitektur, WebRTC) dibaca saat task membutuhkannya.
2. **Tracker lewat script** — orkestrator membaca ±10 baris status/brief, bukan seluruh TASKS.md.
3. **Orkestrator tipis** — kode ditulis di konteks subagent; yang kembali ke konteks utama hanya
   laporan ≤10 baris. Konteks utama tumbuh lambat sehingga loop bisa jalan lama.
4. **Routing model** — Opus mengatur, Sonnet menulis kode, Haiku memverifikasi (Sonnet untuk safety).
5. **`done-when` = perintah yang bisa dijalankan** — lulus/gagal objektif, maksimal 2 putaran
   perbaikan, tidak ada review berputar-putar.
6. **Satu commit per task** — sesi baru melanjutkan dari git + `tasks.py status`, tanpa menjelaskan ulang.
7. **File untuk agent ditulis dalam bahasa Inggris** — tokenisasinya lebih hemat daripada bahasa Indonesia.

## Menambah pekerjaan

Tambah baris di milestone yang sesuai di TASKS.md:

```
- [ ] T19 Judul singkat (deps: T07)
  - area: server
  - done-when: `npm test` <perilaku yang diuji>
```

## Akses dari device lain di jaringan yang sama (LAN)

Kamera hanya jalan di HTTPS (atau localhost), jadi pakai sertifikat self-signed:

```bash
IP=$(ipconfig getifaddr en0)
mkdir -p .certs && openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj "/CN=$IP" \
  -addext "subjectAltName=IP:$IP,DNS:localhost" -keyout .certs/key.pem -out .certs/cert.pem
TLS_CERT=.certs/cert.pem TLS_KEY=.certs/key.pem npm start
```

Buka `https://<IP>:3000` di HP/laptop lain, lalu terima peringatan sertifikat ("Advanced → Proceed").

## Deploy frontend statis (Vercel / Cloudflare Pages)

`npm run build` menyalin `web/` ke `dist/`. Vercel dan Cloudflare Pages hanya meng-host halaman statis;
server signaling WebSocket (`npm start`) harus jalan di host lain (VPS, Fly, Render, dst.), lalu alamatnya
diberikan lewat env `WS_URL` saat build, mis. `WS_URL=wss://signal.example.com/ws npm run build`.
Tanpa `WS_URL`, halaman connect ke `/ws` di host-nya sendiri.

- **Vercel**: `vercel.json` sudah mengatur build command dan output `dist`; set env `WS_URL` di project.
- **Cloudflare Pages**: build command `npm run build`, output directory `dist`, env `WS_URL` dan `NODE_VERSION=24`.

## Deploy server (chacha-vm)

Server signaling jalan di `chacha-vm` sebagai service systemd `randcall` (Node 24 dari apt NodeSource,
kode di `~/randcall`, config di `~/randcall/.env`, data ban/report di `~/randcall/data`), dibuka ke
internet lewat Tailscale Funnel: `wss://chacha-vm.tail8c9c34.ts.net/ws` (nilai `WS_URL` di Vercel).

`npm run deploy` mengirim commit HEAD (bukan perubahan yang belum di-commit) ke VM, menjalankan
`npm ci`, me-restart service, lalu cek health. Di VM, `.env` memuat `HOST=127.0.0.1` (hanya Funnel yang bisa
masuk) dan `/metrics` hanya bisa dibaca dari VM: `ssh chacha-vm curl -s 127.0.0.1:3000/metrics`. Host lain: `npm run deploy -- <host>`.
Log: `ssh chacha-vm journalctl -u randcall -f`.

### TURN (Cloudflare Realtime)

Buat TURN key di dashboard Cloudflare: **Realtime → TURN Server → Create** (secret hanya tampil sekali).
Isi di `~/randcall/.env` di VM, lalu `sudo systemctl restart randcall`:

```
CF_TURN_KEY_ID=<key id>
CF_TURN_KEY_API_TOKEN=<secret>
```

Server meminta kredensial TURN (berlaku 4 jam) ke Cloudflare untuk setiap match; kalau gagal, panggilan tetap
jalan dengan STUN saja dan error tercatat di `journalctl -u randcall`. Biaya: $0.05/GB yang di-relay.
