# Modul: API Routes

> **Tanggung jawab**: Semua endpoint HTTP (auth, bot, percakapan, SLA, scoring,
> knowledge, RBAC). ~43 route handler di `src/app/api/`.
> **Last updated**: 2026-06-18

## Tiga bentuk auth (PENTING — beda penjaga)
| Bentuk | Helper | Dipakai untuk |
|---|---|---|
| **Session** | `getSessionUserId()` / `getSessionUser()` | mayoritas route; cookie, dicek fresh per-request (`isActive`) |
| **Admin-only** | `getAdminUser()` | users, access-control, knowledge, semua PATCH config |
| **Cron eksternal** | `X-API-Key` == `CRON_API_KEY` **ATAU** admin | scheduler di luar proses server |

- **API routes BUKAN dijaga `proxy.ts`** (proxy hanya halaman `/dashboard`). Tiap
  route terproteksi WAJIB cek auth sendiri. Lihat `auth-session.md`.
- **Dual-auth cron** (`admin ATAU X-API-Key`): `scoring/cron`, `scoring/backfill`,
  `sla/dead-air/sweep`, `sla/snapshot/run`. Sengaja terpisah karena scheduler
  jalan di **proses lain** (tak punya cookie) dan TIDAK boleh menyentuh bundle
  server Baileys. Fail-closed bila `CRON_API_KEY` belum di-set.

## RBAC filter (Wave 4)
- `botFilterFor(user)` → `{ id: { in: allowedBots } }` (WHERE di tabel Bot).
- `botIdFilterFor(user)` → `{ in: allowedBots }` (WHERE `botId` di Conversation/
  metric/score). `allBotsAccess=true` → tanpa filter.
- ⚠️ **Fail-open by design**: `GET /bots`, `GET /conversations`, `GET /scoring`
  TIDAK difilter per-user. Yang difilter hanya `conversations/search`,
  `scoring/agents/[botId]`, dan **semua endpoint SLA**. Jika butuh isolasi ketat,
  ini area yang harus ditambal.

## Endpoint per domain
### auth
- `POST /auth/login` `{username,password}` zod → set cookie, `lastLoginAt`. Tolak `isActive=false`.
- `POST /auth/logout` → hapus cookie.
- `GET /auth/me` → user + izin (`allBotsAccess/allowedBots/allowedPages`), dibaca
  fresh dari DB → perubahan izin berlaku tanpa logout.

### bots
- `GET /bots` → list + `aiConfig` (tanpa filter RBAC).
- `POST /bots` `{name,role}` zod → buat row + upsert aiConfig → `connect()` **async tanpa await** (QR via Socket.IO).
- `PATCH /bots/[id]` `{name?,role?,groupMentionEnabled?,workingHours?,aiConfig?}` → upsert aiConfig; `Prisma.DbNull` untuk json nullable.
- `DELETE /bots/[id]` → `deleteBot()` (cascade FK; media di disk TIDAK dibersihkan).
- `POST /bots/[id]/reconnect` → status CONNECTING + `connect()` (QR baru).
- `POST /bots/[id]/logout` → `logout()` (hapus session WA, bot tetap ada).
- `POST /bots/[id]/regenerate-qr` → `reconnectFresh()` (teardown socket → QR fresh; hanya bila ≠ CONNECTED).
- `GET /bots/[id]/connection-status` → `{status, phoneNumber, online: isOnline(id), canRegenerateQr}` (online = state runtime Baileys, bukan DB).

### conversations
- `GET /conversations?botId` → list (limit 200, orderBy lastMessageAt).
- `GET /conversations/search?q` → **pakai `botIdFilterFor`** (satu-satunya yang RBAC).
- `GET /conversations/[id]` → satu `ConversationView` (auto-open dari dashboard via `?c=`).
- `DELETE /conversations/[id]` → cascade pesan (media disk orphan).
- `GET /conversations/[id]/messages` → 500 pesan terakhir.
- `PATCH /conversations/[id]/messages/[msgId]` `{text}` → `editMessage()` (fromMe only; window WA ~15m).
- `DELETE /conversations/[id]/messages/[msgId]` → `revokeMessage()` → `revoked=true, text=null`.
- `POST /conversations/[id]/send` `{text}` → `sendText()`; echo terkirim masuk via `messages.upsert`.
- `POST /conversations/[id]/send-media` (multipart, max 32MB, runtime=nodejs) → `sendMedia()`.
- `PUT /conversations/[id]/takeover` `{takenOver}` → jeda AI per-chat (lihat `ai-reply.md`).
- `POST|DELETE /conversations/[id]/blacklist` → blokir/lepas AI utk nomor chat ini (shortcut header). POST `{scope:"GLOBAL"|"PER_BOT"}`; DELETE lepas penuh. Reuse `AccessControl`, identifier LID+PN. DIRECT saja. Auth sesi (bukan admin-only). Lihat `access-control.md`.
- `GET /conversations/[id]/export` → CSV transkrip (native, tanpa lib).
- `PUT /conversations/[id]/read` → `unreadCount=0` + `markRead()` (read receipt best-effort).
- `DELETE /conversations/[id]/memory` → `memoryResetAt=now()` (clear-memory non-destruktif, transkrip utuh).

> **Rentang waktu analitik**: endpoint Performa (`scoring/leaderboard`,
> `scoring/agents/[botId]`, `sla/reply-report`, `sla/snapshot`) menerima
> `?from=YYYY-MM-DD[&to=YYYY-MM-DD]` (ditafsir WIB, untuk "Hari ini"/Custom) ATAU
> `?days=N` (rolling). Diparse seragam via `resolveRange` (`lib/perf-range.ts`).

### sla (semua difilter `botIdFilterFor`) — lihat `modules/sla.md`
- `GET /sla?days&businessHours` → compliance/p50/p95/distribusi (default businessHoursMs).
- `GET|PATCH /sla/config` (PATCH admin, zod 1s–1h + refine warning<breach → `invalidateSlaThresholds()`).
- `GET|POST /sla/exclusions` + `DELETE /sla/exclusions/[id]` (mutasi admin → `invalidateSlaExclusions()`).
- `GET /sla/pending` → `{ pending, active, thresholds }`. `pending` dari `getPendingView()` (in-memory tracker, elapsed jam-kerja, sudah filter blacklist). `active` dari `getActiveView()` ("Sedang Chat": DIRECT ≤1 jam, bukan pending, bukan blacklist).
- `GET /sla/reply-report?days&businessHours&botId` → daily/byBot(+`botName`)/slowest(+`botName`). `botId` opsional (tetap hormati RBAC).
- `GET /sla/dead-air?state` (OPEN/RESOLVED/ALL) + insiden kini ber-`botName`; `POST /sla/dead-air/sweep?force` (dual-auth).
- `GET /sla/snapshot?days` → snapshot ber-`botName` (untuk tab Tren) + `POST /sla/snapshot/run?date` (dual-auth; date `T12:00:00+07:00` WIB).

### scoring — lihat `modules/scoring.md`
- `GET /scoring` → 100 skor + agregat (botFilterFor).
- `POST /scoring` `{conversationId}` → skor 1 percakapan sinkron (422 bila terlalu pendek). **Guard RBAC**: tolak (403) bila botId percakapan di luar `botIdFilterFor`. Tulis `AiActionLog`.
- `PATCH /scoring/[conversationId]` `{helpfulness,clarity,politeness,resolution, reasons?{key→why}, summary?}` (admin) → koreksi manusia (L1); simpan nilai AI asli di `scores.ai` + `correctedBy`/`correctedAt`. `reasons` digabung (cites dipertahankan); `summary` mirror ke kolom `reasoning`.
- `POST /scoring/cron?days&limit` (dual-auth) — batch untuk scheduler.
- `POST /scoring/backfill?days&limit` (dual-auth) — skor yang belum dinilai.
- `GET /scoring/progress` (admin) → snapshot progress run bulk "Nilai semua": `{running,total,ok,failed,skipped,startedAt,finishedAt,processed,remaining}`. State di `globalThis.scoreBulkProgress` (lihat `modules/scoring.md`). Di-poll UI tiap 1.5s.
- `GET /scoring/agents/[botId]?days` → drilldown: `kpi` + `kpiTrend` (tren harian per dimensi) + `rtDistribution` (bins+pastSla, median/p90/slowest) + `recent` (**guard `botIdFilterFor`**).
- `GET /scoring/funnel?days|from/to&botId` → `{ steps[4], biggestLeak, outcomes }`. conversations/engaged dari jumlah pesan; quoted/ordered & donut dari `scores.outcome` (botFilterFor).
- `GET /scoring/leaderboard?days` → `{ leaderboard, kpis }`. Tiap baris: `avgComposite`, `count`/`countMax`, `medianResponseMs`, `trend[]`, `needsAttention`, `role`, `botName`.
- `GET /scoring/transcripts?days|from/to&botId&outcome&flagged&q&limit&offset` → daftar ter-skor (filter+paginasi, botFilterFor): `{ items, total, hasMore, unscoredCount, staleCount }`. SKIPPED dikecualikan. Tiap item +`error`+`stale` (SCORED & ada chat baru sesudah `scoredAt`). `unscored=1` → mode belum-dinilai.
- `GET /scoring/transcripts/[conversationId]` → detail `{ score, conversation, messages[] }` (RBAC botIdFilterFor; 500 pesan terakhir).
- `DELETE /scoring/transcripts/[conversationId]` (admin) → hapus baris skor (buang gagal/0); percakapan kembali "belum dinilai". Tulis `AiActionLog` (`score.delete`).

### messages (kirim eksternal / N8N)
- `POST /messages/send` `{ bot|botId, nomor, pesan }` → kirim pesan WA dari N8N.
  Auth **`CRON_API_KEY`** (`X-API-Key`/`?apiKey=`), pola sama `reports/daily`.
  `bot`(nama)→botId via `resolveBotIdByName` (botId menang); `nomor` dinormalisasi
  `62<nsn>` + dicek `checkOnWhatsApp` (pakai JID kanonik hasilnya). Tidak online →
  503, nomor tak terdaftar → 404, gagal kirim → 502. Dikirim `asOperator=false` →
  dihitung **Bot Reply**, bukan Takeover (lihat `daily-report-api.md`).

### insights (L5 proaktif) — lihat `modules/insights.md`
- `POST /insights/run` (dual-auth admin/X-API-Key) → `runInsightDetection()` (deterministik + narasi AI).
- `GET /insights?state=OPEN|ACK|ALL` (RBAC botFilter; insight botId null = lintas-bot).
- `PATCH /insights/[id]` (admin) → state `ACK`.

### knowledge (admin) — lihat `modules/rag.md`
- `GET /knowledge` → chunks tanpa embedding (hemat payload).
- `POST /knowledge` `{source,text,botId?}` → `ingestDocument()` (502 bila embed gagal).
- `DELETE /knowledge/[id]`.

### users / access-control (admin)
- `GET|POST /users` + `PATCH|DELETE /users/[id]` → CRUD RBAC. Guard: admin tak bisa
  downgrade/nonaktifkan/hapus **dirinya sendiri** (cegah kunci-diri).
- `GET|POST /access-control` + `DELETE /access-control/[id]` → blacklist; `normalizeIdentifier()`; scope PER_BOT wajib `botId`. Lihat `modules/access-control.md`.

### profile / health / media
- `GET|PUT /profile` (`displayName`) + `PUT /profile/password` (verify current) — self-serve.
- `GET /health` (publik) → `SELECT 1` probe DB.
- `GET /media/[id]` → stream file dari `MEDIA_DIR` (Cache-Control 1th private).

## Gotchas
- Next 16: `params` adalah `Promise<{id}>` → wajib `await params`. `cookies()` async.
- Enum role bot di zod (`SALES|SUPPORT|ADMIN|SALES_INTERNAL`) hardcode → sinkron `prisma/schema.prisma` `BotRole`.
- `getBotManager()` melempar di luar konteks custom server — aman karena API route &
  server jalan satu proses (instance dari `globalThis`). Lihat `decisions/003`.
- Mutasi config SLA wajib panggil invalidator cache (`invalidate*`) atau perubahan
  tak terlihat sampai TTL 60s lewat.
