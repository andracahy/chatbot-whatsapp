# Modul: Scoring (penilaian transkrip)

> **Tanggung jawab**: Nilai kualitas percakapan via 4 KPI AI (LLM structured output) +
> 1 KPI waktu-respons deterministik, simpan ke `TranscriptScore`, sajikan leaderboard & drilldown.
> **Last updated**: 2026-06-24

## Lokasi
- Source: `src/lib/scoring/` — `scorer.ts` (orkestrasi), `turns.ts` (segmen+turn),
  `prompts.ts` (persona editable), `schema.ts` (**sumber kebenaran bentuk `scores` JSON**),
  `trends.ts` (sparkline).
- API: `/api/scoring` (GET list+agregat, POST 1 percakapan), `/scoring/cron` (re-score,
  `?async=1`), `/scoring/backfill`, `/scoring/leaderboard`, `/scoring/agents/[botId]`,
  `/scoring/transcripts` (+`[conversationId]`), `/scoring/eval` (akurasi vs koreksi),
  `/scoring/prompt` (persona per-role, GET/PUT), `/scoring/prompt/versions` (riwayat versi),
  `/scoring/[conversationId]` PATCH (koreksi).
- UI: `performance/transcripts` (skor+koreksi+prompt+akurasi), `leaderboard`, `agents/[botId]`.

## Interface Publik
| Export | Tipe | Dipakai oleh |
|---|---|---|
| `scoreConversation(convId)` | fn → `KpiScores \| null` | POST `/scoring`, batch |
| `scoreRecent(maxAgeDays=7, limit=50)` | fn → count | `/scoring/cron` (re-score; TAK dipakai UI) |
| `backfillUnscored(maxAgeDays=30, limit=50)` | fn → count | `/scoring/backfill`, scheduler |
| `runBackfillGuarded(maxAgeDays=30, limit=100)` | fn → count (−1=dilewati) | `/scoring/backfill` (manual) |
| `readStoredScore(json)` | fn → `ParsedScore` | **semua pembaca `scores`** |

`scores` JSON: 4 KPI (0..5) + `composite` + `responseTime` (KPI ke-5, deterministik, di luar
composite) + `outcome` + `failureReason` + `summary` + `reasons{why,cites}` + `rubricSources`
+ `promptVersion` + `segment{scored,total,partial}`. Saat dikoreksi admin: + `ai` (snapshot AI
asli, ground truth eval) + `correctedBy` + `correctedAt`.

## Logika Inti (MENGAPA)
- **4 KPI AI + 1 deterministik, bukan satu skor**: composite untuk ranking; KPI individual =
  diagnostik. `responseTime` dihitung dari median jeda inbound→outbound (bukan ditebak LLM).
- **Composite = RATA-RATA 4 KPI inti** (2026-06-25), bukan angka holistik dari AI. Dulu pakai
  `result.composite` dari AI (sering tak sinkron dgn KPI → mis. KPI rata 1.0 tapi composite 2.1).
  Kini deterministik `mean(h,c,p,r)` 1 desimal di SCORER & koreksi (PATCH) — selalu cocok dgn KPI
  yang tampil. OUTPUT_SPEC tak lagi minta composite ke AI. Agregat tetap baca `scores.composite`.
- **`schema.ts` = satu kontrak**: dulu tiap route nge-cast `scores` ad-hoc → ganti 1 key =
  rusak senyap di 6+ file. Kini semua lewat `readStoredScore` (toleran, ber-default).
- **Koreksi manusia DILINDUNGI**: `scoreConversation` skip percakapan ber-`correctedBy` →
  re-score tak menimpa ground truth maupun snapshot `scores.ai` yang dipakai `/eval`.
- **Bot vs Agen**: `turns.ts` baca `metadata.source` → balasan AI (`Bot`) vs operator manual
  (`Agen`) dibedakan di transkrip LLM & UI; latensi/atributif jadi lebih jujur.
- **Sinyal khusus-sales (role SALES saja)**: digerbangi `isSalesRole()`/`SALES_ROLES=["SALES"]`
  (sumber tunggal di `schema.ts`), dikumpulkan via klausa `SALES_SPEC` di `scorer.ts`:
  - `outcome`+`failureReason` (corong order) — admin/support/internal tak menghasilkan order →
    tak diminta/disimpan; `readStoredScore` → `outcome:null`; UI sembunyikan badge.
  - `product_knowledge` (0..5 atau `null`=N/A bila tak ada bahasan produk; stok-habis TETAP dinilai).
    `scores.productKnowledge` + `reasons.product_knowledge`; **TIDAK** dilebur ke composite.
  - `SALES_INTERNAL` dikecualikan (internal, bukan order) → hanya 4 KPI inti. Lihat decisions/011.
- **resolution adil pada faktor eksternal**: rubrik OUTPUT_SPEC melarang menurunkan `resolution`
  semata karena stok habis/harga/penolakan bila agen menangani optimal.
- **Prompt: persona editable vs kontrak terkunci**: yang diedit admin (`ScoringPrompt`) hanya
  PERSONA pendek per-role; definisi KPI/JSON/composite ada di `OUTPUT_SPEC`+`SALES_SPEC` (kode,
  TAK editable) → parser stabil + konsisten antar-role. Dirakit runtime: `persona + OUTPUT_SPEC
  + salesClause + rubrikRAG`.
- **Riwayat versi prompt + rollback** (ADR 013): tiap simpan → baris append-only di
  `ScoringPromptVersion` (versi baru = `MAX riwayat +1`); `ScoringPrompt.version` = pointer versi
  AKTIF. Rollback = `POST /scoring/prompt/activate` (arahkan pointer ke versi itu, TANPA versi baru →
  UI tampilkan "vN · aktif"). Non-destruktif. (Panel Akurasi AI dihapus dari dialog — masih ada di
  endpoint `/scoring/eval`.)
- **Funnel sales-only**: `api/scoring/funnel` filter `SALES_ROLES` (conv.bot.role &
  conversation.bot.role) — non-sales tak mencemari corong/outcome.
- **Hanya DIRECT**: batch (`scoreRecent`/`backfill`) filter `type:"DIRECT"` — grup tak bermakna.
- **Hormati blacklist SLA**: kontak di `SlaExclusion` TIDAK dinilai. Sumber kebenaran tunggal —
  `isExcluded()` di-reuse dari `sla/tracker` (bukan duplikasi query). Guard di `scoreConversation`
  (choke point semua jalur, termasuk API per-conv) + pre-filter `dropExcluded` di batch (hemat
  call AI & cegah kontak terblacklist mengganjal slot tiap run). Cache exclusion ~60s.
- **`generateStructured` (structured output)**: JSON valid & repeatable tanpa regex rapuh (L0).
- **`scoreRecent` vs `backfillUnscored`**: re-score rutin vs sapu yang belum pernah dinilai.
  Keduanya idempotent; backfill filter via relasi DB (`transcriptScore: { is: null }`).
- **`backfillUnscored` ikut re-score STALE** (2026-06-25): selain yang belum SCORED, juga
  ambil yang SCORED tapi `conversation.lastMessageAt > scoredAt` (skor basi karena chat baru).
  Prisma tak bisa banding antar-kolom relasi → query SCORED lalu filter JS; koreksi manusia
  DIKECUALIKAN. Unscored prioritas dalam kuota `limit`. Konsekuensi: scheduler & "Nilai semua"
  otomatis menyegarkan skor saat ada aktivitas baru (chat aktif = re-score tiap siklus).
- **Pemicu bulk UI = backfill ber-guard** (ADR 012): tombol "Hitung sekarang" (Funnel) &
  "Nilai semua" (Transkrip) → `/scoring/backfill?async=1` → `runBackfillGuarded` (guard
  `globalThis.bgRunning` BERSAMA scheduler → tak overlap). Re-score hanya jalur eksplisit
  per-percakapan ("Skor ulang"/"Nilai dengan AI"). `scoreRecent`/`/scoring/cron` tak lagi
  dipakai UI tapi dipertahankan untuk re-score eksternal.
- **Progress bulk nyata** (2026-06-25): `scoreMany` membuka session progress di
  `globalThis.scoreBulkProgress` (reset+total di awal, `running` di `finally`);
  `scoreConversation` mengisi `ok/failed/skipped` via `tick()` di cabang terminal (hanya
  saat `running` → call tunggal tak mencemari). `GET /api/scoring/progress` (admin) →
  snapshot + `processed`+`remaining`. UI "Nilai semua" poll endpoint ini 1.5s sampai run
  selesai (bukan timer buta) + panel bar Total/Berhasil/Gagal/Dilewati/Sisa.
- **Alasan gagal/dilewati di-surface** (2026-06-25): `TranscriptScore.error` di-expose di API
  list (`error`) → list item & detail tampilkan alasan (FAILED: pesan error, SKIPPED:
  "transkrip < 2 turn"). Detail: `scores={}` (FAILED/SKIPPED) kini di-treat null → empty-state
  beralasan, bukan KPI 0. Panel hasil persist (tutup manual ×) + angka klik → filter status.
- **Clamp 0..5 + bulat 1 desimal + recompute composite** bila model nakal (defensive).
  KPI & composite kini presisi 1 desimal (mis. 3.7), bukan kelipatan 0.5; OUTPUT_SPEC minta
  AI pakai desimal. Slider koreksi (`score-correct-dialog`) `step=0.1`. PATCH koreksi memang
  sudah terima desimal (`z.number().min(0).max(5)`).
- **Konteks nama pelanggan** (2026-06-25): scorer sisipkan `nameContext` (nama dari `conv.name`,
  bila bukan nomor) → cegah AI keliru menilai "salah sebut nama" saat pesan User menyapa AGEN
  (mis. "hai andra!"), bukan menyebut nama pelanggan sendiri.
- **Batas**: turn segmen-terakhir `< MIN_SCORABLE_TURNS` (env `SCORING_MIN_TURNS`, default **4**)
  → `status=SKIPPED` (terminal, keluar dari pool backfill, bukan return-null senyap). SKIPPED
  **tak ditampilkan** di daftar transkrip (bikin nyampah) & **tak masuk** agregat performa
  (semua agregat filter `status:"SCORED"`). Maks ~60 turn (hemat token).
- **Retry AI** (2026-06-25): panggilan `generateStructured` diretry `SCORING_AI_RETRY` (default 3)
  dgn backoff ringan saat balas null/kosong (transient: timeout/rate-limit model lokal saat batch
  paralel) → kurangi FAILED palsu sebelum mencatat status FAILED.
- **Hapus skor**: `DELETE /api/scoring/transcripts/[conversationId]` (admin) → buang baris skor
  (mis. gagal/0); percakapan kembali "belum dinilai" & bisa di-skor ulang. Tombol "Hapus" di UI.
- **Cap retry FAILED**: `attempts` di-increment tiap gagal; scheduler berhenti meretry saat
  `attempts >= SCORING_MAX_ATTEMPTS` (default 5) — transient sembuh, permanen tak buang call AI.
  Manual re-score (`scoreRecent`/`/scoring`) bypass cap (tak memfilter status/attempts).

## Area Berisiko
- Scoring **bukan real-time**: skor muncul setelah cron/backfill/POST manual.
- **Hanya segmen TERAKHIR dinilai** (jeda >30 mnt = segmen baru) → `outcome`/`resolution`
  hanya cermin sesi terakhir. Ditandai badge `segment.partial` di UI (transparan, belum dinilai-penuh).
- AI down → `scoreConversation` return `null` (fail-safe) → tetap unscored, ter-backfill nanti.

## Gotchas
- `cron`/`backfill` dual-auth (admin ATAU `X-API-Key`); scheduler in-process pakai `backfill`
  (aman, skip SCORED). `cron?async=1` fire-and-forget (custom server long-running → aman).
- Batch ber-cap concurrency 4 (`scoreMany`) — jangan banjiri provider AI.
- **Gerbang AI GLOBAL** (2026-06-25): semaphore `acquireAiSlot/releaseAiSlot` di `globalThis`
  (`AI_CONCURRENCY`, env `SCORING_AI_CONCURRENCY`, default 4) membungkus `generateStructured`.
  Dibagi SEMUA jalur (bulk/scheduler/skor manual) → total panggilan AI scoring serempak ≤ N
  walau user klik banyak "Skor ulang" saat batch jalan. Slot dilepas saat backoff retry.
- Composite di-aggregate in-memory dari `scores.composite` (mengikuti nilai TERKOREKSI bila ada).
- Relasi `Conversation.transcriptScore` 1-1 (FK cascade) — menghapus percakapan menghapus skornya.

## Belum Dipahami / Perlu Investigasi
- [ ] Kualitas/konsistensi skor LLM pada transkrip produksi — pantau via panel Akurasi AI
      (`/scoring/eval`: MAE/bias/kecocokan outcome). Butuh akumulasi koreksi manusia dulu.
- [ ] Kebijakan segmen: nilai seluruh percakapan vs hanya segmen terakhir (kini: terakhir + badge).
