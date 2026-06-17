# Map — WA Bot Manager

> Memori kerja Claude untuk project ini. Baca file ini dulu setiap sesi.
> **Last updated**: 2026-06-17

## Apa ini
Platform manajemen **multiple bot WhatsApp** (Baileys) dengan dashboard realtime.
Buat bot → QR muncul realtime via Socket.IO → scan → status "Terhubung" otomatis.
Dirancang dengan **fondasi AI berlapis** agar balasan AI bisa ditambah tanpa ubah
call site.

## Status (MVP — sudah jalan & terverifikasi)
- ✅ Login admin (single admin, di-seed dari env)
- ✅ CRUD bot (nama + role) + status realtime
- ✅ QR realtime saat bot dibuat → scan → CONNECTED otomatis
- ✅ Reconnect/backoff, logout, delete
- ✅ Chat logging: catat pesan customer/bot/grup + halaman Percakapan + balas manual
  + download media (live) + history sync best-effort (`modules/chat-logging.md`)
- ✅ Layer 0 AI (OpenWebUI) siap; balasan AI BELUM disambung ke pesan masuk

## Peta cepat
| Mau tahu... | Baca |
|---|---|
| Gambaran sistem | `architecture/overview.md` |
| Tech stack + alasan | `architecture/stack.md` |
| Alur data (QR, reconnect, AI) | `architecture/data-flow.md` |
| Fondasi AI berlapis | `modules/ai-layer0.md` |
| Engine WhatsApp | `modules/baileys-engine.md` |
| Chat / catat percakapan | `modules/chat-logging.md` |
| Realtime QR/status/chat | `modules/realtime.md` |
| Auth & proteksi route | `modules/auth-session.md` |
| Endpoint API | `modules/api-routes.md` |
| Dashboard UI | `modules/dashboard-ui.md` |
| Keputusan penting | `decisions/` |

## Yang WAJIB diketahui sebelum menyentuh kode
1. **Singleton di `globalThis`** (BotManager, io, prisma, aiService) — custom
   server & Next API routes adalah instance modul berbeda. Lihat `decisions/003`.
2. **Custom server di-bundle esbuild → `node .server-dist/server.mjs`**, BUKAN
   `tsx` dan BUKAN `next start`. Baileys v7 ESM-only gagal di tsx. Lihat `decisions/001` & `004`.
3. **Baileys v7** (wajib — v6 gagal QR & tak bisa nomor dari LID). Lihat `decisions/001`.
4. **Session Baileys di DB**, bukan file (`usePostgresAuthState`).

## Next (di luar MVP)
Auto-reply AI (sambung L1 `AiService.generateReply` ke event `messages.upsert` di
BotManager) → RAG L2 (pgvector) → multi-user RBAC.
