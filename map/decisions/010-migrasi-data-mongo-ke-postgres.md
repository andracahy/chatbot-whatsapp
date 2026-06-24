# ADR 010 — Migrasi data produksi Mongo (chatbot lama) → Postgres (wabot baru)

> **Status**: DIEKSEKUSI di produksi (migrasi awal 2026-06-20 · resync 2026-06-23) · **Idempotent**
> **Tanggal**: 2026-06-20 (awal), 2026-06-23 (importer dibuat idempotent untuk top-up berulang)
> **Sumber**: `chatbot-mongo-prod` (Mongo 4.4, DB `chatbot`) → `wabot-postgres-prod` (PG 16, DB `wabot`)
> **Skrip**: `deploy/migrate/` (dump-mongo.sh + migrate-from-mongo.mjs + README.md)

## Konteks
Sistem lama (Express + Mongo) dan baru (Next + Prisma/PG) jalan berdampingan di NAS
(`/volume1/DEV_Environment/chatbot` & `chatbot-whatsapp`). Target Postgres masih KOSONG.
User minta: bawa serta status operasional pelanggan (blacklist, SLA-exclusion, takeover)
supaya tidak perlu set ulang manual + seed tiap akun bot dengan chat 7 hari terakhir.

## Keputusan
Migrasi **satu arah, sekali jalan**, lewat `mongoexport` → JSON → importer Prisma yang
dijalankan DI DALAM container `wabot-app-prod` (punya `@prisma/client` + DATABASE_URL).

**Insert langsung via Prisma (BUKAN lewat handler WA)** — sengaja, supaya import TIDAK
memicu auto-reply / greeting / SLA metric retroaktif.

## Pemetaan (lama → baru)
| Lama (Mongo) | Baru (Postgres) | Catatan |
|---|---|---|
| `bots` (role `sales/support/admin/sales-internal`) | `Bot` (SALES/SUPPORT/ADMIN/SALES_INTERNAL) | phone device-suffix `:NN` dibersihkan; `status=DISCONNECTED` |
| `conversations` (`jid`, `isTakenOver`, `lastGreetingDate`) | `Conversation` (`remoteJid`, `takenOver`, `lastGreetedAt`) | type dari suffix: `@g.us`→GROUP, lain→DIRECT; `@lid`→phoneNumber null |
| `chatlogs` (7 hari terakhir) | `Message` | `isFromBot`→direction/fromMe; tanpa `waMessageId`→ID sintetis `mongo_<_id>` |
| `accesscontrols` **BLACKLIST saja** | `AccessControl` | identifier → digit (`normalizeIdentifier`); **WHITELIST di-drop** (sistem baru blacklist-only) |
| `slaexclusions` | `SlaExclusion` | `jid`→identifier digit; label dibawa |

## Yang TIDAK dimigrasi (sengaja)
- **Session Baileys** (auth state) — storage beda → 4 bot harus **scan QR ulang**.
- **WHITELIST** access control (1 entri) — tak ada padanan di sistem baru.
- **ConversationMemory** lama — sistem baru pakai tabel `Message` sebagai memory.
- **File media fisik** — hanya path (`mediaPath`) dicatat; file belum disalin (tahap 1).

## Hasil (terverifikasi)
4 Bot · 970 Conversation (58 takeover, 78 grup) · 10.254 Message · 37 AccessControl · 14 SlaExclusion.
Skip wajar: 2 broadcast, 7 conversation botId-yatim, 28 pesan waMessageId duplikat.

## Konsekuensi
- Scheduler scoring sistem baru akan **menilai ulang** percakapan historis (dikehendaki user).
- **Rollback** bersih: target mulai kosong → `TRUNCATE "Message","Conversation","AccessControl","SlaExclusion","Bot" CASCADE`.
- Idempotent: rerun aman via unique key (`Bot` di-guard, butuh `--force`).
