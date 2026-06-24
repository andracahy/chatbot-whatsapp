# Migrasi data Mongo (chatbot lama) → Postgres (wabot baru)

Migrasi **sekali jalan** dari produksi Mongo ke Postgres. Lihat ADR
`map/decisions/010-migrasi-data-mongo-ke-postgres.md` untuk konteks & pemetaan.

## Yang dimigrasi
Bot, Conversation (semua, kecuali broadcast), Message (**7 hari terakhir**),
AccessControl (**BLACKLIST saja**), SlaExclusion. Status takeover & blacklist terbawa.

## Yang TIDAK dimigrasi
- Session Baileys → **4 bot harus scan QR ulang** setelah migrasi.
- WHITELIST, ConversationMemory lama, file media fisik (hanya path dicatat).

## Cara jalan (di NAS, butuh sudo Synology)

```sh
# 1) Dump koleksi Mongo → JSON (read-only). Edit kredensial bila perlu.
sh deploy/migrate/dump-mongo.sh           # output → deploy/migrate/dump/*.json
#    (di produksi dijalankan langsung: mongoexport ke /tmp/migrate)

# 2) Stage importer + JSON ke container app (punya @prisma/client + DATABASE_URL)
docker cp /tmp/migrate wabot-app-prod:/tmp/migrate
docker cp deploy/migrate/migrate-from-mongo.mjs wabot-app-prod:/app/

# 3) DRY-RUN dulu (tanpa tulis) — validasi pemetaan & hitungan
docker exec -w /app -e MIGRATE_DIR=/tmp/migrate wabot-app-prod \
  node /app/migrate-from-mongo.mjs --dry-run

# 4) LIVE (tulis ke Postgres). IDEMPOTENT — aman dijalankan berulang (top-up/resync).
#    Bot dipetakan via phoneNumber (tak dobel); Message dedup; AccessControl/SLA refresh.
docker exec -w /app -e MIGRATE_DIR=/tmp/migrate wabot-app-prod \
  node /app/migrate-from-mongo.mjs

# 5) Bersihkan PII temporer
docker exec wabot-app-prod rm -f /app/migrate-from-mongo.mjs
docker exec wabot-app-prod rm -rf /tmp/migrate && rm -rf /tmp/migrate
```

## Catatan teknis
- Importer = ESM polos pakai `@prisma/client` — **wajib** jalan dari `/app`
  (resolusi `node_modules` ke atas). JSON dibaca dari `MIGRATE_DIR` (default `/tmp/migrate`).
- Idempotent: Conversation upsert `(botId,remoteJid)`, Message `createMany skipDuplicates`
  `(botId,waMessageId)`. Rerun aman.
- **Rollback** (target mulai kosong):
  `TRUNCATE "Message","Conversation","AccessControl","SlaExclusion","Bot" CASCADE;`

## Flag
- `--dry-run` : hitung & validasi tanpa menulis.

## Idempotensi (resync)
Aman dijalankan berulang untuk top-up data terbaru:
- **Bot** dicocokkan ke existing via `phoneNumber` (lalu `name`) — TIDAK bikin dobel; bot baru di Mongo otomatis dibuat.
- **Conversation** upsert `(botId,remoteJid)` — state takeover/greeting/preview diperbarui.
- **Message** `createMany skipDuplicates` `(botId,waMessageId)`; tanpa waMessageId → ID sintetis stabil `mongo_<_id>`.
- **AccessControl** (note `migrasi:*`) & **SlaExclusion** → refresh penuh (delete-then-insert) dari Mongo.
