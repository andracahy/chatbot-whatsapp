# WA Bot Manager

Manajemen **multiple bot WhatsApp** (Baileys) dengan dashboard realtime. Buat bot
→ QR muncul realtime → scan → langsung tampil "Terhubung" tanpa reload.

Dirancang dengan **fondasi AI berlapis** (Layered Stack) supaya balasan AI bisa
ditambahkan tanpa mengubah call site.

## Stack

- **Next.js 16** (App Router) + React 19 + Tailwind v4
- **Baileys v7** (`@whiskeysockets/baileys`) — engine WhatsApp
- **Socket.IO** — push QR & status realtime
- **PostgreSQL + Prisma 6** — user, bot, session, signal keys, config AI
- **Custom server** (`server.ts`) — membungkus Next + Socket.IO + BotManager dalam 1 proses
- **OpenWebUI** sebagai AI provider (OpenAI-compatible) untuk MVP

> Catatan runner: Baileys v7 menarik dependency ESM-only `whatsapp-rust-bridge`
> yang gagal di-resolve loader `tsx`. Karena itu custom server **tidak** dijalankan
> via tsx, melainkan di-bundle `esbuild` (node_modules external) lalu dijalankan
> `node .server-dist/server.mjs` — Node ESM native me-resolve baileys dengan benar.
> Lihat `scripts/esbuild-server.mjs`.

## Arsitektur Layered AI (fondasi balasan AI)

| Layer | Implementasi | Status |
|---|---|---|
| **L0 Gateway/Drivers** | `src/lib/ai/ai-service.ts` — facade tunggal, provider pluggable | ✅ |
| L1 Reactive Features | `generateReply()` (balasan chat) | fondasi siap |
| L2 Retrieval (RAG) | pgvector (slot disiapkan) | 🔜 |
| L3 Agent Surface | tools/MCP per bot | 🔜 |
| **L4 Security** | `src/lib/ai/security.ts` — fence teks user sebagai data, scrub output | ✅ prinsip |
| L5 Proactive | insights/detector | 🔜 |

**Prinsip:** semua panggilan AI lewat `AiService` (choke point). Ganti provider /
tambah RAG / hardening cukup di L0 — handler pesan tidak berubah.

## Struktur

```
server.ts                     # bootstrap: Next + Socket.IO + BotManager
prisma/schema.prisma          # User, Bot, BotSession, BotSignalKey, BotAiConfig
src/
  lib/
    ai/                       # Layer 0: facade + provider OpenWebUI + security
    baileys/
      auth-state.ts           # usePostgresAuthState (session di DB, bukan file)
      bot-manager.ts          # Map<botId, socket>, reconnect, QR, logout
    realtime.ts               # emitter Socket.IO (singleton di globalThis)
    db.ts / auth.ts / session.ts
  app/
    login/  dashboard/        # halaman
    api/auth/  api/bots/      # endpoint
  components/                 # dashboard-client, bot-card, qr-modal, status-badge
  proxy.ts                    # proteksi route (Next 16 "proxy", eks-middleware)
```

## Menjalankan (lokal, dev)

1. Siapkan PostgreSQL (mis. via Docker):
   ```bash
   docker run -d --name wabot-pg -e POSTGRES_USER=wabot -e POSTGRES_PASSWORD=wabot \
     -e POSTGRES_DB=wabot -p 5432:5432 postgres:16-alpine
   ```
2. Copy env & sesuaikan:
   ```bash
   cp .env.example .env
   ```
   Wajib di-set: `DATABASE_URL`, `AUTH_SECRET` (≥32 char, generate acak:
   `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`),
   `ADMIN_USERNAME` (default `admin`), `ADMIN_PASSWORD`, dan kredensial OpenWebUI.
   Login dashboard pakai **username + password**.
3. Migrasi + seed admin:
   ```bash
   npm run db:migrate      # buat tabel
   npm run db:seed         # buat akun admin dari .env
   ```
4. Jalankan:
   ```bash
   npm run dev             # http://localhost:8080
   ```

## Deploy (Synology Container Manager / Docker)

```bash
cp .env.example .env       # isi nilai produksi
docker compose up -d --build
```

- `docker-compose.yml` menjalankan **app + postgres**.
- Startup container otomatis: `prisma migrate deploy` → `prisma db seed` → start.
- Akses di port `8080`. Untuk Cloudways/VPS, compose yang sama bisa dipakai.

## MVP yang sudah jalan

- ✅ Login admin (single admin, di-seed)
- ✅ Dashboard daftar bot + status realtime
- ✅ Buat bot (nama + role: Sales / Support / Admin / Sales Internal)
- ✅ QR muncul realtime saat bot dibuat → scan → status "Terhubung" otomatis
- ✅ Hubungkan ulang & hapus bot
- ✅ Fondasi L0 AI (OpenWebUI) siap dipakai untuk balasan

## Belum termasuk (next)

Kirim/terima & auto-reply pesan (pakai `AiService.generateReply`), RAG (L2),
multi-user RBAC, pairing code.
