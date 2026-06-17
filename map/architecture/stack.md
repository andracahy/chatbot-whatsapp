# Architecture — Stack

> **Last updated**: 2026-06-17

| Layer | Pilihan | Alasan singkat |
|---|---|---|
| Runtime | Node.js 20+ | syarat Baileys v7 |
| Framework | Next.js 16 (App Router) + React 19 | fullstack 1 app, ringkas untuk Synology |
| Engine WA | `@whiskeysockets/baileys` **v7** | v6 gagal QR & tak bisa nomor dari LID (lihat `decisions/001`) |
| Realtime | Socket.IO | reconnect otomatis, push QR/status matang |
| DB | PostgreSQL + **Prisma 6** | relational; Prisma 6 hindari driver-adapter v7 (lihat `decisions/002`) |
| Auth | jose (JWT HS256) + bcryptjs | httpOnly cookie, single admin |
| Styling | Tailwind v4 | bawaan scaffold |
| AI provider | OpenWebUI (OpenAI-compatible) | MVP; pluggable di L0 |

## Runner server (PENTING)
Custom server TIDAK dijalankan via `tsx`. Baileys v7 menarik `whatsapp-rust-bridge`
(ESM-only, export hanya `import`) → tsx gagal resolve. Server di-**bundle esbuild**
(`scripts/esbuild-server.mjs`, node_modules external) → `node .server-dist/server.mjs`.
Node ESM native me-resolve baileys dengan benar. Lihat `decisions/001`.

- `npm run dev` → `scripts/dev-server.mjs` (esbuild watch + restart node child)
- `npm run build` → `next build` + bundle server
- `npm run start` → `node .server-dist/server.mjs`
- `seed.ts` boleh tetap pakai `tsx` (tidak impor baileys)

## Versi yang di-pin
- Prisma **6** (bukan 7) — v7 maksa `prisma.config.ts` + driver-adapter.
- Baileys **^7.0.0-rc13**.

## Env penting (`.env`)
`DATABASE_URL`, `AUTH_SECRET` (≥32 char, random), `ADMIN_USERNAME` (default "admin"),
`ADMIN_PASSWORD`, `OPENWEBUI_BASE_URL`, `OPENWEBUI_API_KEY`, `AI_DEFAULT_MODEL`,
`PORT` (default 8080).
