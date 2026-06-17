# Architecture — Overview

> **Last updated**: 2026-06-17

## Bentuk sistem
Satu proses Node.js (`server.ts`) yang menjalankan **tiga hal sekaligus**:
1. **Next.js** (App Router) — UI + API routes
2. **Socket.IO** — push QR & status ke browser realtime
3. **BotManager** — pegang semua koneksi Baileys (`Map<botId, WASocket>`)

Pilihan single-process disengaja: target 1-20 bot, tak perlu queue/worker. Lihat
`decisions/004` & `decisions/005`.

## Kenapa custom server
App Router TIDAK bisa host WebSocket server di route handler. Socket.IO butuh akses
ke server HTTP mentah → `server.ts` membungkus Next (`app.getRequestHandler()`) +
Socket.IO + BotManager. Entry point = `server.ts` (via `tsx`), bukan `next start`.

## Komponen & tanggung jawab
```
Browser ──HTTP──> Next (app/, api/)         ── CRUD bot, auth
   │
   └───WebSocket──> Socket.IO (server.ts)   ── terima bot:qr, bot:status
                         │
        emit ◄──────── BotManager ──────► Baileys ──► WhatsApp
                         │
                      Prisma ──► PostgreSQL (bot, session, signal keys, ai config)
```

## Jembatan antar-konteks (KRITIS)
Custom server (di-load `tsx`) dan Next API routes (di-bundle Next/Turbopack)
adalah **instance modul terpisah**. `import` yang sama bisa menghasilkan dua objek
berbeda. Solusinya: semua singleton (`BotManager`, `io`, `prisma`, `aiService`)
disimpan & dibaca dari **`globalThis`**. Server boot yang membuat instance; API
route hanya mengambil. Lihat `decisions/003`.

## Fondasi AI berlapis (Layered Stack)
Semua panggilan AI lewat **satu choke point** `AiService` (Layer 0). Provider
(OpenWebUI sekarang) pluggable. RAG (L2), agent (L3), hardening (L4), proactive
(L5) bisa ditambah di L0 tanpa menyentuh handler pesan. Lihat `modules/ai-layer0.md`.
