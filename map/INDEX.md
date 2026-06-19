# Map — WA Bot Manager

> Memori kerja Claude untuk project ini. Baca file ini dulu setiap sesi.
> **Last updated**: 2026-06-18 (audit + tambah export.md, scheduler.md)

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
- ✅ **Auto-reply AI tersambung** (L0→L1→L4): intent ringan, memory dari tabel
  Message, multi-provider fallback, anti-loop & anti-spam (Wave 1-2)
- ✅ Kontrol operasional: toggle AI per-bot, system prompt, jam kerja (timezone),
  balas @mention grup, takeover manual (jeda AI per-chat)
- ✅ L1 structured output + human-handoff · access control (black/whitelist)
- ✅ RBAC multi-user (admin/operator, izin per-bot/halaman) — Wave 4
- ✅ SLA response metrics (Wave 5) · transcript scoring 5 KPI (Wave 6)
- ✅ RAG L2 (embedding Json + cosine JS, gated `AI_RAG_ENABLED`) — Wave 7
- ✅ Frontend: nav, halaman Performa / Akun / Pengaturan (Wave 8)

## Peta cepat
| Mau tahu... | Baca |
|---|---|
| Gambaran sistem | `architecture/overview.md` |
| Tech stack + alasan | `architecture/stack.md` |
| Alur data (QR, reconnect, AI) | `architecture/data-flow.md` |
| Fondasi AI berlapis (choke point provider) | `modules/ai-layer0.md` |
| **Auto-reply: kapan & apa yang dibalas** (gate L1) | `modules/ai-reply.md` |
| Engine WhatsApp | `modules/baileys-engine.md` |
| Chat / catat percakapan | `modules/chat-logging.md` |
| Realtime QR/status/chat | `modules/realtime.md` |
| Auth & proteksi route | `modules/auth-session.md` |
| Endpoint API (semua domain) | `modules/api-routes.md` |
| **Export laporan harian (N8N)** | `modules/daily-report-api.md` |
| **SLA: metrik balas, pending, dead-air** | `modules/sla.md` |
| Scoring transkrip (5 KPI) | `modules/scoring.md` |
| RAG / knowledge base | `modules/rag.md` |
| Access control (blacklist) | `modules/access-control.md` |
| DB eksternal MySQL (smartjmp/alvamitra) | `modules/external-db.md` |
| Display name percakapan (prioritas sumber) | `modules/display-name.md` |
| Dashboard UI (pasca reorg IA) | `modules/dashboard-ui.md` |
| Export CSV percakapan | `modules/export.md` |
| Background jobs (scoring + insight cron) | `modules/scheduler.md` |
| **RBAC multi-user (admin/operator, filter bot & halaman)** | `modules/rbac.md` |
| Audio transcode + avatar cache (Baileys I/O) | `modules/media-utils.md` |
| Keputusan penting | `decisions/` |

## Yang WAJIB diketahui sebelum menyentuh kode
1. **Singleton di `globalThis`** (BotManager, io, prisma, aiService) — custom
   server & Next API routes adalah instance modul berbeda. Lihat `decisions/003`.
2. **Custom server di-bundle esbuild → `node .server-dist/server.mjs`**, BUKAN
   `tsx` dan BUKAN `next start`. Baileys v7 ESM-only gagal di tsx. Lihat `decisions/001` & `004`.
3. **Baileys v7** (wajib — v6 gagal QR & tak bisa nomor dari LID). Lihat `decisions/001`.
4. **Session Baileys di DB**, bukan file (`usePostgresAuthState`).

## ⚠️ WAJIB sebelum run (setelah Wave 2-8)
1. Nyalakan Docker → `docker compose -f docker-compose.dev.yml up -d`
2. `npm run db:migrate` (apply migrasi akumulatif: groupMention, workingHours,
   takenOver, RBAC User, AccessControl, ResponseMetric, TranscriptScore, KnowledgeChunk)
3. `npm run db:seed` (admin → role ADMIN)
4. (opsional RAG) set `AI_RAG_ENABLED=true` + `AI_EMBED_MODEL` di `.env`
5. Tes end-to-end: scan bot → aktifkan AI di Pengaturan → kirim pesan

## Next (opsional / belum)
Edit-permission UI lebih kaya, dashboard SLA realtime, scheduler cron internal
untuk scoring, upgrade RAG ke pgvector bila KB besar, streaming AI reply.
