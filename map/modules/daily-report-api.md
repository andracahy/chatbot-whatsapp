# Modul: Daily Report API (export N8N)

Endpoint export laporan chat harian untuk integrasi **eksternal** (N8N → Excel/
Spreadsheet), BUKAN halaman dashboard. Port dari project lama (`chatbot`). Jangan
tertukar dengan **Reply Report** (in-app, basis `ResponseMetric`, `/api/sla/reply-report`).

- Route: `GET /api/reports/daily` — [route.ts](../../src/app/api/reports/daily/route.ts)
- Service: `generateDailyReport()` — [daily-report.ts](../../src/lib/reports/daily-report.ts)
- Auth: **API Key** (`CRON_API_KEY`), bukan sesi. Key dari header `X-API-Key` ATAU
  query `?apiKey=` — cocok untuk cron/N8N tanpa login flow.

## Output — array polos, BUKAN envelope
Service balikkan `{ data, meta }`, TAPI route sengaja hanya kirim `result.data` →
**array polos** `DailyReportRow[]` (kompatibel N8N Spreadsheet node). `meta` dihitung
tapi tidak dikirim. Kolom (urut, sama persis project lama):
`tanggal | noWhatsapp | namaKontak | botName | userMessage | botReply | takeover | penyesuaian`.

Query: `date` (YYYY-MM-DD, default hari ini **WIB**) · `botId` (cuid) **ATAU** `botName`
(default semua bot). Boundary harian WIB dihitung manual (`Date.UTC(...) - 7 jam`), bukan lib TZ.

### Filter per nama bot (`botName`)
- `resolveBotIdByName()` (di `daily-report.ts`) resolusi nama → botId. Cocok untuk N8N
  (botId cuid susah dihafal). Mis. `?botName=sales bandung`.
- **Normalisasi tahan-banting**: trim + collapse spasi ganda + case-insensitive →
  `Sales Bandung` = `sales bandung` = `SALES  BANDUNG`. Spasi di URL otomatis `%20`/`+`.
- **Nama bot TAK unik** (schema `Bot.name` bukan `@unique`) → bila kembar, balas **409**
  + `candidates` (daftar botId), TIDAK diam-diam ambil yang pertama. Tak ketemu → **404**.
- **Presedensi**: bila `botId` & `botName` dikirim bersama → `botId` menang (lebih spesifik).

## Pembeda AI vs Operator (kolom Takeover)
Sumber data = tabel **`Message`** (bukan `ResponseMetric`). Pairing user↔reply
sequential (`pairMessages`): INBOUND = user, OUTBOUND = balasan. Kolom **Bot Reply**
vs **Takeover** dibedakan dari `Message.metadata.source === "operator"`.

⚠️ **Penanda operator** ditambahkan di jalur kirim dashboard:
[operator-origin.ts](../../src/lib/baileys/operator-origin.ts) — `sendText`/`sendMedia`
([bot-send.ts](../../src/lib/baileys/bot-send.ts)) catat `waMessageId` ke registry
globalThis; [message-store.ts](../../src/lib/baileys/message-store.ts) baca saat persist
echo (OUTBOUND) → set `metadata.source`. Balasan AI lewat jalur lain (handler
`maybeAutoReply`) → tak bertag → masuk kolom Bot Reply. **Hanya berlaku pesan BARU**
(data lama tanpa tag jatuh ke Bot Reply).

## Filter — exclude grup & "Abaikan" SLA
- Grup (`@g.us` / `type=GROUP`) dibuang. `totalConversations` hitung non-grup saja.
- Nomor yang di-"Abaikan" di dashboard SLA (`SlaExclusion`, scope GLOBAL/PER_BOT)
  dikecualikan — query langsung di service (`getExclusionSets`), cek via
  `normalizeIdentifier` atas `remoteJid` & `phoneNumber`. Kosong → no-op.

## GOTCHA
- Env `CRON_API_KEY` wajib diisi di `.env` (fail-closed → 500 bila kosong).
- Registry operator (`operatorSentIds`) di-memori per proses; bila echo tak pernah
  datang, id menumpuk (volume operator rendah → diabaikan).
