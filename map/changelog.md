# Map Changelog

---

## 2026-06-26 — Koreksi drift `sla.md`: boot fresh-start (bukan rehydrate)

- **Temuan** (saat menjawab "apa yang block SLA pasca-restart"): `sla.md` masih
  mendokumentasikan boot memanggil `rehydratePending()`, padahal `server.ts:86-91`
  sudah **menghapusnya** (fresh-start, by-design) sejak changelog "SLA auto-reset
  saat up". `rehydratePending()` masih ada di `tracker.ts` tapi tak dipanggil.
- **Yang "block" SLA beberapa menit pasca-restart (semua by-design, bukan bug)**:
  1. Pending Map mulai **kosong** (fresh-start) → "Belum Dibalas" sepi sampai ada
     pesan masuk BARU; burst lama tak dibangun ulang.
  2. **Dead-air sweep pertama ditunda ~1 mnt** (`DEAD_AIR_BOOT_DELAY_MS`, env
     `SLA_DEAD_AIR_BOOT_DELAY_MS`) — beri jeda bot reconnect & sync riwayat.
  3. Implisit: tracking butuh bot Baileys connected (per cutover, bot perlu QR ulang).
- **Diperbaiki** `sla.md`: baris Boot, tabel interface `rehydratePending`, bagian
  "Perilaku saat restart" (gabungan fresh-start + dead-air boot-delay), Area Berisiko.

---

## 2026-06-26 — Endpoint kirim pesan untuk N8N (`POST /api/messages/send`)

- **Kebutuhan**: N8N perlu mengirim pesan WA tanpa login flow & tanpa percakapan
  yang sudah ada (endpoint lama `conversations/[id]/send` pakai sesi + butuh `conv`).
- **Endpoint baru** `POST /api/messages/send` body `{ bot|botId, nomor, pesan }`:
  - Auth: **`CRON_API_KEY`** (header `X-API-Key` atau `?apiKey=`) — pola sama persis
    `reports/daily`. Fail-closed bila key kosong (500).
  - `bot` (nama) → botId via `resolveBotIdByName()` (reuse dari `daily-report.ts`;
    teruskan 404/409+candidates). `botId` menang bila keduanya dikirim.
  - `nomor` → `nationalSignificant()` (`phone.ts`) → `62<nsn>`; `checkOnWhatsApp()`
    cek terdaftar → pakai **JID kanonik** hasil `onWhatsApp` (bukan rakit sendiri).
    Tidak terdaftar → 404. Bot tidak online → 503.
- **Tag laporan**: dikirim `asOperator=false` → masuk kolom **Bot Reply**, BUKAN
  Takeover. `sendText` (`bot-send.ts`) kini punya opsi `{ asOperator?: boolean }`
  (default true, jadi caller dashboard tak berubah). `markOperatorSent` hanya jalan
  bila `asOperator !== false`.
- **Baru di engine**: `bot-send.checkOnWhatsApp()` + `BotManager.checkOnWhatsApp()`.
- `tsc --noEmit` bersih. Lihat `modules/api-routes.md` (bagian `messages`).

---

## 2026-06-25 — Transkrip: tombol "Buka chat" ke halaman percakapan

- **Kebutuhan**: dari pane detail transkrip tak ada jalan langsung ke percakapan
  aslinya untuk konteks/balas.
- **Fix** (`transcript-score-client.tsx`): tombol "Buka chat" di header pane tengah →
  `Link` ke `/dashboard/chat?c=<conversationId>` (mekanisme auto-open `?c=` yang sudah
  ada di `chat-client.tsx`). Buka di tab baru (`target=_blank`) agar review transkrip
  tak hilang. Tanpa route baru. `tsc --noEmit` bersih.

---

## 2026-06-25 — Koreksi skor: bisa edit alasan & ringkasan

- **Kebutuhan**: dialog Koreksi cuma ubah angka → teks alasan/ringkasan tetap dari AI
  & jadi tak sinkron (mis. Kesopanan diset 5 tapi alasan masih "salah sebut nama").
- **PATCH** (`scoring/[conversationId]/route.ts`): terima opsional `reasons` (key→why,
  digabung ke reasons existing, `cites` dipertahankan) + `summary` (mirror ke kolom
  `reasoning`). Skema zod diperluas.
- **Dialog** (`score-correct-dialog.tsx`): textarea alasan per-KPI + ringkasan; body
  scrollable (`max-h-70vh`). Nilai awal diisi dari skor existing
  (`transcript-score-client.tsx`). `tsc --noEmit` bersih.

---

## 2026-06-25 — Scoring: gerbang concurrency AI global (anti-overload)

- **Kebutuhan**: skor manual per-percakapan tak dibatasi → klik banyak "Skor ulang"
  (apalagi saat "Nilai semua" jalan) bisa membanjiri provider AI (4 + N call).
- **Fix** (`scorer.ts`): semaphore GLOBAL `acquireAiSlot/releaseAiSlot` di `globalThis`
  (`AI_CONCURRENCY`, env `SCORING_AI_CONCURRENCY`, default = `BATCH_CONCURRENCY` 4)
  membungkus panggilan `generateStructured`. SEMUA sumber (bulk, scheduler, manual)
  berbagi gate yang sama → total call AI scoring serempak ≤ N, dari mana pun asalnya.
  Slot dilepas saat backoff retry. Antrean FIFO (slot dioper ke waiter, active stabil).
- Manual single yang menunggu slot tetap tampil spinner (akurat). `tsc --noEmit` bersih.

---

## 2026-06-25 — Skor ulang: loading per-percakapan + spinner

- **Keluhan**: "Skor ulang" tak ada progress visual (cuma teks); state loading global →
  saat A di-skor lalu pindah ke B, tombol B ikut tampak "Menilai…".
- **Root**: state `scoring` boolean global, tak terikat percakapan; callback async juga
  bisa menimpa detail B dgn hasil A.
- **Fix** (`transcript-score-client.tsx`): `scoring` → `scoringIds: Set<string>` (mendukung
  >1 skor bersamaan). Awalnya dipakai `scoringId` tunggal, TAPI saat skor A lalu skor B,
  nilai A tertimpa → indikator loading A hilang (request A tetap jalan). Set memperbaikinya:
  tiap id ditambah saat mulai & dihapus saat selesai, independen. Tombol loading bila
  `scoringIds.has(selectedId)`; spinner inline di tombol + list item; guard double-trigger.
  `selectedRef` guard: loadDetail pasca-skor hanya bila percakapan itu masih dibuka.
  `tsc --noEmit` bersih.

---

## 2026-06-25 — Composite = rata-rata 4 KPI (bukan angka holistik AI)

- **Keluhan**: composite 2.1 padahal KPI 0/0/4/0 (rata-rata = 1.0) → "dari mana?".
- **Root**: `scorer.ts` dulu pakai `result.composite` (angka holistik dari AI) bila ada,
  rata-rata hanya fallback. Angka AI sering TAK sinkron dgn KPI → membingungkan. Juga
  inkonsisten: jalur koreksi (PATCH) memang sudah pakai rata-rata.
- **Fix**: composite kini SELALU = `mean(helpfulness, clarity, politeness, resolution)`
  dibulatkan 1 desimal. Angka composite dari AI diabaikan; prompt OUTPUT_SPEC tak lagi
  minta composite. Deterministik, selalu cocok dgn KPI tampil, konsisten dgn koreksi.
- Berlaku skor BARU (re-score). Skor lama tetap pakai composite lama sampai di-skor ulang.
  `tsc --noEmit` bersih. Restart server.

---

## 2026-06-25 — Scoring: nilai desimal + perbaiki salah-sebut-nama

- **Keluhan**: (1) skor cuma kelipatan 0.5 (tak ada 3.7 dsb); (2) AI menilai agen
  "salah sebut nama" padahal benar — kasus "User: hai andra! / Agen: haii albar!"
  (pelanggan = Albar; "andra" itu sapaan ke agen).
- **Desimal**: slider koreksi `step 0.5 → 0.1` (PATCH sudah terima desimal sejak awal).
  `clamp` di scorer kini bulatkan 1 desimal. OUTPUT_SPEC minta AI pakai 1 desimal
  (mis. 3.7), bukan bulat/kelipatan 0.5. (`score-correct-dialog.tsx`, `scorer.ts`)
- **Nama pelanggan**: scorer kini sertakan `nameContext` ke prompt — beri tahu nama
  pelanggan (peran "User") & ingatkan sapaan dalam pesan User bisa ditujukan ke AGEN,
  jangan dinilai "salah sebut nama". Hanya bila `conv.name` bukan nomor telepon.
- Berlaku untuk skor BARU (re-score/Nilai semua). Skor lama perlu "Skor ulang".
  `tsc --noEmit` bersih. Restart server (scorer ikut bundle).

---

## 2026-06-25 — Scoring: re-score otomatis saat ada chat baru (stale)

- **Kebutuhan**: percakapan yang sudah ter-skor lalu dapat chat baru → skornya basi
  & tak pernah diperbarui (backfill/scheduler hanya ambil yang belum SCORED).
- **`backfillUnscored` kini 2 sumber** (`scorer.ts`): (1) belum SCORED [prioritas],
  (2) **STALE** = SCORED tapi `conversation.lastMessageAt > scoredAt`. Prisma tak bisa
  banding antar-kolom relasi → ambil SCORED lalu filter JS; koreksi manusia DIKECUALIKAN
  (dilindungi). Unscored didahulukan dalam kuota `limit`, stale isi sisanya. Karena
  scheduler & "Nilai semua" sama-sama pakai backfill → stale ikut dinilai ulang otomatis.
- **API list** (`transcripts/route.ts`): tiap item +`stale` (SCORED & !corrected &
  lastMessageAt>scoredAt). Response +`unscoredCount` (count query) +`staleCount`.
- **UI** (`transcript-score-client.tsx`): header "N ter-skor · N belum dinilai (klik) ·
  N perlu re-score". Badge **"Chat baru"** di list item & chip "Chat baru sejak dinilai"
  di detail (→ "Skor ulang"). `tsc --noEmit` bersih.
- ⚠️ Efek samping: percakapan aktif akan ter-re-score tiap siklus scheduler (selalu
  stale) — biaya AI naik untuk chat yang terus berlanjut. Trade-off disepakati (skor segar).

---

## 2026-06-25 — Transkrip: infinite scroll daftar kiri

- Ganti tombol "Muat lebih" → **auto-load saat scroll** mendekati dasar (`onScroll`,
  ambang 160px). Pakai `onScroll` (bukan IntersectionObserver/ref) karena `listPane`
  dirender di dua tempat (desktop & mobile) → ref akan bentrok.
- Indikator dasar daftar: **spinner "Memuat lagi…"** saat fetch, **"Scroll untuk memuat
  lagi"** saat masih ada data, **"— akhir daftar —"** saat habis (user tahu posisi).
- State baru `loadingMore` + `loadMore()` ber-guard ganda (cegah fetch dobel saat scroll
  cepat). `perf/transcript-score-client.tsx`. `tsc --noEmit` bersih.

---

## 2026-06-25 — Scoring: hapus skor, ambang min naik, retry AI, bersih dari list

Lanjutan feedback uji scoring. Empat perbaikan:
- **Hapus skor**: `DELETE /api/scoring/transcripts/[conversationId]` (admin) + tombol
  "Hapus" di UI (footer skor & state Gagal). Buang skor gagal/0 → conv kembali belum
  dinilai. Tulis `AiActionLog` (`score.delete`).
- **Ambang minimum naik**: `MIN_SCORABLE_TURNS` (env `SCORING_MIN_TURNS`, default **4**,
  dari sebelumnya hardcode 2). Conv < 4 turn → SKIPPED. Dipilih 4 (bukan 5/6) agar Q&A
  lengkap pendek spt 5-pesan tetap dinilai & dapat kredit performa; bisa dinaikkan via env.
- **SKIPPED tak nyampah**: dikecualikan dari daftar transkrip (scored & "belum dinilai").
  FAILED tetap tampil (badge + coba lagi). Agregat performa SUDAH aman (semua filter SCORED)
  — "0" yang terlihat user cuma display list, sudah diperbaiki (non-SCORED tak tampil angka).
- **Retry AI**: `generateStructured` diretry `SCORING_AI_RETRY` (default 3) + backoff saat
  balas kosong → kurangi FAILED palsu (root cause kegagalan: provider balas null intermittent).
- `tsc --noEmit` bersih. Butuh restart server (scorer + route ikut bundle custom server).

---

## 2026-06-25 — Scoring UI: alasan gagal/dilewati + hasil bisa di-review

- **Keluhan**: setelah "Nilai semua" — tak tahu kenapa gagal/dilewati, & panel hasil
  auto-hilang (tak bisa review).
- **Root**: (1) alasan SUDAH ada di `TranscriptScore.error` ("AI tak mengembalikan
  hasil" / "transkrip < 2 turn") tapi tak di-expose API list. (2) FAILED/SKIPPED simpan
  `scores={}` → di client `s={}` truthy → detail render kartu KPI semua 0, bukan
  empty-state. (3) panel di-`setTimeout(...,6000)` (keliru).
- **Fix API** (`scoring/transcripts/route.ts`): tambah field `error` di item ter-skor.
- **Fix UI** (`perf/transcript-score-client.tsx`):
  - `s` kini null bila `scores` kosong → detail tampil empty-state beralasan (SKIPPED:
    "transkrip terlalu pendek"; FAILED: pesan error + tombol "Coba nilai lagi").
  - Panel hasil **tidak auto-hilang**; ada tombol tutup (×). Angka Berhasil/Gagal/
    Dilewati **bisa diklik** → filter daftar ke status itu (`reviewStatus`).
  - List item: badge Gagal/Dilewati selalu tampil + alasan inline (`explainScoreError`).
  - Filter status tambah opsi "Dilewati" (SKIPPED).
- **Catatan root-cause kegagalan**: bukan bug scoring — AI (OpenWebUI) balas kosong/
  timeout intermittent saat concurrency 4. Kandidat follow-up: retry ringan / turunkan
  concurrency. `tsc --noEmit` bersih.

---

## 2026-06-25 — Seed dummy untuk uji UI scoring

- **Tujuan**: data uji menu Transkrip/Scoring (alur "Nilai semua" + progress UI).
- **Script baru**: `prisma/seed-dummy-scoring.ts` (`npm run db:seed-dummy-scoring`).
  Idempotent, scope sempit: bot **test-bot** + nomor prefix `62898` + akun prefix
  `demo_`. (Beda dari `seed-dummy.ts` lama yang pakai "Bot Dummy (test)" + prefix 62899.)
- **Isi**: 10 percakapan DIRECT **belum dinilai** (8 scoreable + 2 ping 1-turn →
  SKIPPED saat scoring, untuk menguji counter "Dilewati"). Plus 4 akun dummy: 1 admin +
  3 operator (akses semua bot / hanya test-bot / tanpa bot) untuk uji RBAC. Password
  semua akun `demo1234` (dev only).
- Tak ada skor di-seed (sengaja) → klik "Nilai semua" memanggil AI sungguhan.

---

## 2026-06-25 — Daily Report: filter pakai `botName`

- **Kebutuhan**: N8N panggil `/api/reports/daily` pakai nama bot ("Sales Bandung",
  "Support Jkt") — botId cuid susah dihafal & rapuh.
- **Fix** (`lib/reports/daily-report.ts`): `resolveBotIdByName()` — normalisasi trim +
  collapse spasi + case-insensitive → `Sales Bandung`=`sales bandung`. Resolusi ke botId
  lalu pakai ulang `generateDailyReport` (logika report tak berubah).
- **Route** (`api/reports/daily/route.ts`): param `botName`; `botId` menang bila keduanya
  dikirim. Nama TAK unik (`Bot.name` bukan @unique) → kembar = **409** + `candidates`,
  tak ketemu = **404**.
- `tsc --noEmit` bersih.

---

## 2026-06-25 — Scoring: progress nyata untuk "Nilai semua"

- **Kebutuhan**: tombol bulk "Nilai semua" (Transkrip) tak menampilkan progress —
  hanya label "Menilai…", polling buta 30 dtk lalu berhenti walau server bisa masih
  jalan. User tak tahu jumlah/berhasil/gagal/sisa.
- **Root**: backfill `async=1` fire-and-forget; tak ada state progress di server.
- **Fix backend** (`scoring/scorer.ts`): progress store di `globalThis.scoreBulkProgress`
  (`{running,total,ok,failed,skipped,startedAt,finishedAt}`). `scoreMany` membuka
  session (reset + set total, `running` di `finally`); `scoreConversation` mengisi
  counter via `tick()` di tiap cabang terminal (SCORED/koreksi=ok, SKIPPED=skipped,
  catch=failed) — hanya saat `running` (panggilan tunggal POST tak mencemari).
- **Endpoint baru** `GET /api/scoring/progress` (admin-only) → snapshot + `processed`
  + `remaining`.
- **Fix frontend** (`perf/transcript-score-client.tsx`): `scoreAll` poll `/progress`
  tiap 1.5s sampai run benar-benar selesai (flag `sawRunning`, cap ~5 mnt), bukan
  timer buta. Panel progress: bar + Total/Berhasil/Gagal/Dilewati/Sisa, ikon SVG
  (bukan warna saja), `animate-spin`→check saat selesai, auto-hide 6 dtk.
- Catatan: progress = per-run (limit batch 200). Bila scheduler sedang jalan,
  klik bulk di-skip guard (`bgRunning`) tapi UI tetap menampilkan progress run
  scheduler yang aktif. `tsc --noEmit` bersih.

---

## 2026-06-24 — SLA: reaksi emoji CS = "sudah terbalas"

- **Kebutuhan**: reaksi (emoji) dari CS/operator ke pesan customer harus
  menghilangkan percakapan dari antrian "Belum Dibalas".
- **Root**: reaksi datang via event `messages.reaction` (terpisah dari
  `messages.upsert`) dan tak dicatat sebagai Message → `trackMessage` tak pernah
  jalan → burst SLA menggantung walau CS sudah merespons.
- **Fix**: hook baru di `bot-handler.ts` `messages.reaction` — bila `saved.senderJid
  === "me"` & bukan pencabutan (`emoji !== ""`) → `markRepliedByReaction(conversationId,
  reactedAt)`. `persistReaction` kini ikut kembalikan `conversationId`. `reactedAt`
  dari `reaction.senderTimestampMs` (sudah ms, bisa Long).
- **tracker.ts**: ekstrak `recordReply()` (tutup burst + catat ResponseMetric) jadi
  sumber tunggal dipakai OUTBOUND (`trackMessage`) & reaksi. Gate reaksi identik
  (DIRECT + human-handled + bukan blacklist). Perilaku OUTBOUND lama tak berubah.
- Keputusan desain: reaksi DICATAT sebagai ResponseMetric (ikut rata-rata &
  compliance), bukan sekadar dibuang dari antrian. `tsc --noEmit` bersih.
- ⚠️ Butuh **restart server** (loop SLA & handler di-boot sekali).

---

## 2026-06-24 — Display name: tolak nomor ter-mask WA sebagai nama

- **Root cause**: WA kirim nomor ter-mask privasi ("+62••••••06") sebagai `name` kontak tak
  tersimpan; `persistContacts` menyimpannya apa adanya → jadi `Conversation.name` (source contact)
  → tampil sebagai judul disensor (padahal subtitle nomor penuh). Lihat decisions/008.
- **Fix**: `isNumericName()` (`lib/phone.ts` — ada digit tanpa huruf) menyaring nama numerik di
  `persistContacts` (`bot-handler.ts`, simpan `realName`) + `pickName` (`display-name.ts`, kontak &
  pushName). UI fallback ke nomor PENUH.
- **Cleanup data lama**: migrasi `20260624080000_clear_masked_names` set `name`/`nameSource` → null
  untuk baris numerik (Conversation + WhatsAppContact) → re-resolusi pada pesan berikut.
- **Pulihkan pushName**: `resolveInitialName` (`message-store.ts`) kini disuapi pushName HIDUP pesan
  masuk (bukan `conversation.name`), + guard re-resolve saat conv tanpa nama & pesan masuk membawa
  pushName (`!fromMe && !name && senderName`). Sebelumnya pushName ditimpa contact-mask (rank 2>1)
  & tak ikut pulih setelah cleanup → "langsung nomor". Kini fallback urut: Alvamitra → kontak →
  pushName → nomor.
- `tsc --noEmit` bersih; migrasi terterap dev (data-only, tak perlu regen client).

---

## 2026-06-24 — Dashboard "Belum Dibalas": kartu compact (final)

- `components/dashboard/pending-queue.tsx` (`PendingQueue`) — bentuk akhir setelah iterasi:
  - **Timer menit+detik ringkas**: `fmtLive` (`22m 53d`, `text-[11px]` seperti versi awal,
    tabular-nums). Format colon jam-tangan (`16:13`) + ukuran raksasa (`text-5xl`) + rail +
    label "menunggu dibalas" dicoba lalu **ditolak** (terlalu ramai/jelek) → compact.
  - **Chip bot pinned pojok kanan-atas** (flex `items-start`, `mt-0.5`); **nama wrap** ke bawah
    (tak di-`truncate`) → nama panjang tak terpotong.
  - **Ban-button (blacklist) pindah ke kanan-bawah** agar tak tabrakan dengan chip.
  - **Preview pesan terakhir**: `p.lastText` 2 baris `line-clamp-2` (sudah ada di `SlaPendingItem`).
  - Grid `grid-cols-1 sm:2 xl:3`; tanpa skala mode-Fokus, tanpa rail. Padding `p-3`, gap `1.5`.
- Verifikasi: `tsc --noEmit` bersih. Murni presentational (data `/api/sla/pending` tak berubah).

---

## 2026-06-24 — Prompt versi: hapus versi, tutup modal saat simpan, anti versi-duplikat

- **Hapus versi**: `DELETE /api/scoring/prompt/versions?role=&version=` (tolak versi aktif, 409) +
  tombol ✕ per baris riwayat (disabled untuk versi aktif).
- **Simpan menutup modal** saat sukses (tak lagi menggantung).
- **Anti versi-duplikat**: Simpan kini **disabled bila teks == versi aktif** (`loadedPrompt`
  baseline). Memperbaiki "v2 → Pakai v1 → Simpan → malah v3" — sekarang setelah Pakai v1, Simpan
  nonaktif (tak ada perubahan) jadi tak bikin versi redundan.
- `tsc --noEmit` bersih.

---

## 2026-06-24 — Prompt: rollback = aktifkan versi langsung + hapus panel Akurasi AI

- **Rollback diperbaiki** (UX): "Pakai vN" kini **mengaktifkan versi itu langsung** (pointer)
  via `POST /api/scoring/prompt/activate` — UI menampilkan "vN · aktif", bukan bikin versi baru
  yang membingungkan. PUT (simpan teks baru) hitung versi = `MAX(riwayat)+1` agar tetap unik
  setelah pointer mundur. Tombol jadi "Aktif" untuk versi aktif, "Pakai" untuk lainnya.
- **Panel "Akurasi AI (vs koreksi manusia)" dihapus** dari dialog prompt (+ komponen `EvalPanel`
  & interface `EvalData`). Data masih ada di endpoint `/scoring/eval` bila perlu disurfacekan lagi.
- ADR 013 + scoring.md disesuaikan. `tsc --noEmit` bersih.

---

## 2026-06-24 — Riwayat versi + rollback prompt penilaian (ADR 013)

- Tabel append-only `ScoringPromptVersion` (`role,version,systemPrompt,updatedBy,createdAt`,
  unique `(role,version)`); migrasi `20260624060000_scoring_prompt_history` + seed prompt aktif
  yang ada jadi versi pertamanya.
- PUT `/api/scoring/prompt`: transaksi atomik = update pointer aktif (`ScoringPrompt`) + insert
  riwayat. Route baru GET `/api/scoring/prompt/versions?role=`.
- UI `scoring-prompt-dialog.tsx`: panel "Riwayat versi" collapsible + tombol "Pakai" (muat teks
  versi lama ke editor → Simpan = versi baru, rollback non-destruktif).
- Split persona-editable vs kontrak-terkunci DIPERTAHANKAN (cuma history yang ditambah).
  `tsc --noEmit` bersih; migrasi terterap ke DB dev.

---

## 2026-06-24 — Scoring: pemicu bulk = backfill ber-guard (bukan re-score)

- **Keputusan** (ADR 012): tombol bulk "Hitung sekarang" (Funnel) & "Nilai semua" (Transkrip)
  pindah dari `scoreRecent` (re-score) → `backfillUnscored` (isi yang belum dinilai). Re-score
  tinggal jalur eksplisit per-percakapan.
- **`scorer.ts`**: `runBackfillGuarded()` — guard `globalThis.bgRunning` bersama schedule
  (`lib/scheduler.ts`) → manual + schedule tak overlap. Return -1 bila dilewati.
- **`/api/scoring/backfill`**: dukung `async=1` + pakai guarded runner + logAiAction.
- **Klien**: Funnel `recompute` & Transkrip `scoreAll` → `/api/scoring/backfill?...&async=1` + poll.
  Sekalian betulkan **bug backslash Funnel** (`"\api\scoring\cron"` → 404 senyap) & **mismatch
  tooltip Transkrip**.
- `scoreRecent` + `/api/scoring/cron` tetap ada (tak dipakai UI). Verifikasi: `tsc --noEmit` bersih.
- Doc: `decisions/012-scoring-bulk-backfill.md`.

---

## 2026-06-24 — Filter akun di Funnel: hanya bot SALES

- `AgentFilter` (`perf/filters.tsx`) dapat prop opsional `salesOnly` → filter daftar bot via
  `isSalesRole(b.role)` (pakai role dari `/api/bots`/BotView). Funnel-client pakai `<AgentFilter salesOnly />`.
- Bila `botId` di URL ternyata non-sales → dibersihkan otomatis (cegah query funnel kosong).
- Komponen tetap dipakai bersama halaman lain tanpa `salesOnly` (default semua bot).

---

## 2026-06-24 — outcome/failureReason jadi sales-only + konsolidasi role sales

- **outcome/failureReason hanya role SALES**: pindah ke klausa `SALES_SPEC` (`scorer.ts`); non-sales
  tak diminta/disimpan. "Order atau bukan" tak relevan untuk admin/support/internal. `ParsedScore.outcome`
  → `Outcome|null`; `readStoredScore` kembalikan null bila absent. UI transkrip sembunyikan badge
  outcome saat tak ada (`hasOutcome`).
- **Konsolidasi**: `SALES_ROLES=["SALES"]` + `isSalesRole()` sumber tunggal di `schema.ts`, dipakai
  scorer (product_knowledge + outcome) & funnel. product_knowledge DIPERSEMPIT dari SALES+SALES_INTERNAL
  → **SALES saja** (SALES_INTERNAL = internal, bukan order; konsisten dgn funnel).
- `tsc --noEmit` bersih. eval `outcomeAgreement` null-safe (dampak minor pada koreksi non-sales).

---

## 2026-06-24 — Funnel: hanya role SALES (admin/support/internal tak jadi order)

- `api/scoring/funnel/route.ts`: filter `FUNNEL_ROLES = ["SALES"]` di convWhere (`bot.role`) &
  transcriptScore (`conversation.bot.role`). Sebelumnya corong menghitung SEMUA role → puncak
  corong & breakdown outcome tercemar non-sales (conversion tampak rendah palsu).
- SALES_INTERNAL sengaja DIKECUALIKAN (komunikasi internal, bukan order pelanggan).
- Leaderboard/agen TIDAK diubah: composite = metrik mutu lintas-role (sah dibandingkan).

---

## 2026-06-24 — Scoring: dimensi product_knowledge khusus sales (Option C) + resolution adil

- **product_knowledge (sales-only, opsional, bisa N/A)**: `scorer.ts` tambah `PRODUCT_KNOWLEDGE_SPEC`
  (hanya role SALES/SALES_INTERNAL) → `scores.productKnowledge` (number|null) + `reasons.product_knowledge`.
  TIDAK masuk composite (metrik sales terpisah; lintas-role tetap sebanding). `schema.ts` +
  `readPkReason`/field di `ParsedScore`. UI `transcript-score-client.tsx`: kartu "Pengetahuan Produk"
  (render saat number; badge "N/A — tak ada bahasan produk" saat null). Koreksi aman (spread `...cur`).
- **resolution adil**: OUTPUT_SPEC larang turunkan resolution semata karena stok habis/harga bila
  agen menangani optimal (hasil bisnis tetap di outcome/failureReason).
- ADR: `decisions/011-product-knowledge-scoring.md`. Tanpa migrasi (scores = JSON). Efek ke skor
  ke depan + re-score manual; historis aman (reader toleran). `tsc --noEmit` bersih.

---

## 2026-06-24 — SLA: rekonsiliasi burst saat pesan ditarik (revoke)

- **Bug**: customer tarik pesan → burst pending SLA menggantung. Conversation tetap di
  "Belum Dibalas" padahal isi pesan sudah hilang (operator bingung balas apa). Root cause:
  jalur revoke (`messages.update` → `applyMessageUpdate`) hanya set `revoked=true`, tak pernah
  menyentuh `globalThis.slaPending`. Invariant "pesan terakhir INBOUND = pending" dilanggar
  tanpa rekonsiliasi.
- **Fix** (`sla/tracker.ts`): `reconcileAfterRevoke(conversation)` — cek pesan masuk non-revoked
  setelah balasan keluar terakhir. Tak ada → buang burst. Masih ada → geser `inboundAt` ke pesan
  masuk tertua yang hidup (elapsed tak dihitung dari pesan terhapus). Dipanggil dari handler
  `messages.update` di `baileys/bot-handler.ts` hanya saat `res.message.revoked`.
- **Dashboard** (`dashboard-live-client.tsx`): wire `onMessageUpdate` → `scheduleRefetch()`. Revoke
  kirim `message:update` (bukan `message:new`/`sla:alert`) → tanpa ini antrian tak refetch sampai
  poll 60s. Burst di Map dibuang di proses yang sama, jadi `/api/sla/pending` langsung lihat update.
- Verifikasi: `tsc --noEmit` bersih di file terdampak. Butuh restart server (loop SLA boot sekali).
- Doc: `modules/sla.md` (Gotchas revoke).

---

## 2026-06-24 — SLA: sweep dead-air pertama 1 mnt pasca-boot (dari 15 mnt)

- `sla/monitor.ts`: boot-delay sweep dead-air pertama dari ~15 mnt → **1 mnt** (`DEAD_AIR_BOOT_DELAY_MS`,
  env `SLA_DEAD_AIR_BOOT_DELAY_MS`, default 60_000). Interval rutin tetap 15 mnt.
- Caranya: `lastDeadAirAt = Date.now() - DEAD_AIR_EVERY_MS + DEAD_AIR_BOOT_DELAY_MS` → syarat
  `> DEAD_AIR_EVERY_MS` terpenuhi ~1 mnt setelah boot. Tetap beri jeda bot reconnect/sync agar chat
  yang dibalas saat down tak ke-flag palsu, tapi SLA cepat aktif lagi pasca-restart.

---

## 2026-06-24 — Robustness scheduler scoring: 3 gap ditutup

- **Gap #1 (clog ping pendek)**: `turns<2` kini tulis baris terminal `status=SKIPPED` (bukan
  return-null tanpa baris) → `backfillUnscored` mengecualikan SKIPPED. Slot batch tak lagi dimakan
  ping 1-baris. Trade-off: conv SKIPPED yang bertumbuh dievaluasi ulang via manual "Nilai semua".
- **Gap #2 (FAILED retry tanpa batas)**: kolom `attempts` (increment tiap FAILED); backfill ambil
  `FAILED && attempts < SCORING_MAX_ATTEMPTS` (default 5). Transient sembuh, permanen berhenti.
- **Gap #3 (overlap)**: re-entrancy guard `globalThis.bgRunning` di `scheduler.ts`.
- Schema: migrasi `20260624040000_score_robustness` (enum `SKIPPED` + `attempts Int @default(0)`).
- Verifikasi: `tsc --noEmit` bersih. (Prisma engine DLL terkunci `next dev` saat generate — TS
  client tetap ter-update; copy DLL diabaikan, tak memengaruhi typecheck/build container.)
- Doc: `modules/scheduler.md` (Robustness scheduler) + `modules/scoring.md` (Batas/Cap retry).

---

## 2026-06-24 — Scoring transkrip hormati blacklist SLA

- **Root cause**: scoring (`scorer.ts`) hanya filter `type:"DIRECT"` — kontak di `SlaExclusion`
  tetap dinilai, padahal SLA tracker mengecualikannya. Blacklist tak konsisten antar-fitur.
- **Fix (sumber kebenaran tunggal)**: export `isExcluded()` dari `sla/tracker.ts` (sebelumnya
  private) → reuse di scoring (bukan duplikasi query/cache). Guard di `scoreConversation` (choke
  point semua jalur termasuk API per-conv) + helper `dropExcluded` pre-filter di `scoreRecent`/
  `backfillUnscored` (hemat call AI, cegah kontak terblacklist mengganjal slot batch tiap run).
- Batch select tambah `botId,remoteJid`; identifier dinormalisasi via `normalizeIdentifier`.
- Verifikasi: `tsc --noEmit` bersih; tak ada circular import (`tracker` tak import scoring).
- Doc: `modules/scoring.md` ("Hormati blacklist SLA").

---

## 2026-06-24 — SLA: abaikan grup + tampilkan nama bot di kartu

- **Grup TIDAK masuk SLA**: `trackMessage` (`tracker.ts`) guard `conversation.type !== "DIRECT"`
  → return (+ hapus burst nyangkut). SLA = waktu respons manusia ke chat 1-1.
- **Nama bot di kartu SLA**: `BotMeta`+`getBotMetaMap` tambah `name`; `SlaPendingItem`/`SlaActiveItem` +`botName`; `getPendingView`/`getActiveView` isi dari meta; UI `pending-queue.tsx` & `active-chats.tsx`
  tampilkan "Bot: <nama>".
- Deploy prod terverifikasi (port 1501, healthy). Catatan deploy: sempat konflik nama container
  saat recreate → fix `docker rm -f` container nyangkut lalu `compose up` ulang.

---

## 2026-06-24 — SLA dashboard: hapus badge dead-air + tambah hitungan "Cepat"

- `dashboard/pending-queue.tsx`: hapus badge "N dead-air" di section "Belum Dibalas"
  (+ bersihkan prop `deadAir` & fetch `/api/sla/dead-air` di `dashboard-live-client.tsx`).
- `dashboard/speed-chart.tsx`: tambah badge **Cepat** (`summary.fast`, hijau) di sebelah
  badge **Terlambat** (`summary.breaches`) — sebelumnya cuma Terlambat.
- Deploy prod terverifikasi (port 1501, healthy). Fitur dead-air (sweep/audit) tetap ada,
  hanya badge di live dashboard yang dihilangkan.

---

## 2026-06-24 — SLA reset saat boot + DEPLOY bot-mgmt ke prod (port 1501)

- **SLA auto-reset saat up** (`server.ts` + `monitor.ts`): hapus `rehydratePending()` saat boot
  → antrian pending mulai FRESH. Alasan: saat app down, balasan agent belum ter-sync →
  rehydrate menandai chat yang SUDAH dibalas sebagai "menunggu balasan" (false pending).
  Plus tunda sweep dead-air pertama ~15 mnt (`lastDeadAirAt=Date.now()` di `startSlaMonitor`)
  beri waktu sync. Riwayat metrik/dead-air dari DB tak terpengaruh.
- **Deploy ke prod terverifikasi**: port **1501**, migration `bot_mgmt_robustness` applied,
  kolom temperature di-drop, bundle tanpa `rehydratePending`, bot-card "Putuskan" ada.
- **Deploy gotcha tercatat**: `build-export.bat` menyalin `.env` laptop → NAS (Windows `copy`
  PRESERVE mtime). Kalau `.env` laptop salah `APP_PORT`, port prod ikut salah. `.env` NAS
  di-set 1501 via sudo (build manual tak meng-update-nya). Jalur tar andal: save lokal →
  Copy-Item ke `wabot-app.tar` (bukan `docker save` langsung ke SMB yang sering hang).

---

## 2026-06-24 — Manajemen bot lebih robust (best-practice Baileys) + hapus temperature

**Trigger**: komparasi dgn sistem lama — UI manajemen bot baru lebih tipis & ada edge case
reconnect. Mesin (auto-reconnect/backoff/boot-recovery) sudah ADA; yang kurang UX + robustness.

- **Reconnect best-practice** (`bot-manager.ts` `handleClose`): klasifikasi `DisconnectReason`.
  FATAL (440 connectionReplaced, 403 forbidden, 500 badSession, 411 multideviceMismatch) →
  status **ERROR**, STOP (tak loop). loggedOut(401) → LOGGED_OUT + clearAll. restartRequired(515)
  → reconnect langsung. Lainnya → backoff (maks 5×). Sebelumnya conflict 440 ikut backoff → loop.
- **Method baru** `disconnect()`: putus TANPA logout (session tetap → "Hubungkan" tanpa QR).
- **Observability** (schema): `Bot.lastConnectedAt/lastError/lastDisconnectReason/reconnectAttempts`
  - status enum **ERROR**. Diisi saat open/close, ditampilkan di kartu bot.
- **UI** (`bot-card.tsx`): tombol per-status — Hubungkan, **Ganti akun** (reset QR), **Putuskan**,
  **Logout** (sebelumnya endpoint logout tak ada tombolnya) + info "online terakhir"/alasan/percobaan.
  API baru `POST /api/bots/[id]/disconnect`.
- **Hapus temperature** dari setting bot (UI + patchSchema + kolom `BotAiConfig.temperature` di-drop
  via migration). Aman: auto-reply override per-intent (`intent.ts`); support/admin pakai default 0.7
  konstan di `config.ts`.
- Migration `20260624020000_bot_mgmt_robustness` (di-apply ke dev; prod via `migrate deploy` saat deploy).

---

## 2026-06-24 — SLA hormati jam kerja: fallback global (opsi B) + deploy kode terbaru

**Trigger**: SLA di prod baru "nyala" malam hari. Akar: bot hasil migrasi `workingHours=null`,
dan kode baru memperlakukan null = 24/7 (tanpa fallback global seperti sistem lama).

- **`src/lib/ai/working-hours.ts`**: tambah `DEFAULT_BUSINESS` (09–17 WIB, Sen–Sab, tunable via
  env `BUSINESS_OPEN/CLOSE/DAYS/TZ`) + helper `effectiveHours()`. `workingHours` **null** →
  fallback global; bot **eksplisit `enabled:false`** tetap 24/7 (opt-out dihormati). Berlaku ke
  `checkWorkingHours` (gate AI) + `isWithinWorkingHoursAt`/`businessHoursBetween` (SLA tracker,
  monitor, dead-air). Replikasi `BUSINESS_HOURS_CONFIG` sistem lama.
- **Insiden**: sempat deploy versi BUG (replace_all bikin `effectiveHours` rekursif → stack
  overflow). Ditemukan via uji tsx, diperbaiki, redeploy.
- **Deploy gotcha**: `docker save` LANGSUNG ke SMB Z: tidak andal (hang/gagal exit 255). Jalur
  andal: `docker save` ke disk lokal → `Copy-Item` ke Z: → `docker load`. Catatan: `save`→`load`
  BuildKit attestation **mengubah image ID** → verifikasi pakai cek source di image, bukan ID.
- Image baru juga membawa seluruh WIP (fix greeting grup, refactor sales, fitur Reaction +
  migrasi `add_reaction_table`) — lihat entri 2026-06-23.

---

## 2026-06-23 (malam) — Migrasi PENUH + persiapan cutover ke port 1501

**Trigger**: user mau project baru MENGGANTIKAN produksi lama di port 1501, data terkini
(chat penuh, bot, user admin/operator). Gap fitur di-skip dulu.

- **Backup prod lama**: `mongodump` DB `chatbot` + `pg_dump` `wabot` + config →
  `/volume1/DEV_Environment/backup/cutover-20260623/`.
- **Importer diperluas** (`deploy/migrate/migrate-from-mongo.mjs`): tambah **User**
  (upsert by username; `password` bcrypt → `passwordHash` langsung; role lower→UPPER;
  allowedBots ObjectId→Bot.id; `chat-logs`→`chat`; allPagesAccess=true; crmApiKey di-skip),
  **WhatsAppContact** (11.128), **ResponseMetric** + **DeadAirIncident** (id deterministik
  `m_<oid>` + clamp INT4 untuk ms besar). Chatlog **full** (tanpa filter 7 hari).
- **Hasil terverifikasi**: User 5 · Bot 5 · Conversation 1.067 · Message **49.783** ·
  WhatsAppContact 11.128 · AccessControl 37 · SlaExclusion 34 · ResponseMetric 3.416 ·
  DeadAirIncident 343. Password lama langsung berfungsi (bcrypt kompatibel).
- **Cutover port**: `APP_PORT` di `.env` prod baru di-set `1501→1501` (backup `.env` disimpan).
  **Swap container BELUM dijalankan** (menunggu konfirmasi — mematikan prod lama + butuh scan QR).
- WhatsAppContact di-refresh otomatis oleh sync runtime saat bot CONNECTED (lihat `bot-handler.ts`).

---

## 2026-06-23 — Resync data Mongo → Postgres (idempotent, top-up)

**Trigger**: sistem baru belum dipakai (4 bot masih DISCONNECTED, 0 pesan baru sejak
20 Jun); Mongo lama masih aktif & tumbuh. User minta salin ulang data terbaru.

- **Importer dibuat idempotent** (`deploy/migrate/migrate-from-mongo.mjs`): Bot dipetakan
  ke existing via `phoneNumber` (tak bikin dobel), Conversation upsert, Message
  `skipDuplicates` (ID sintetis stabil), AccessControl/SlaExclusion **refresh penuh**.
- **Hasil prod terverifikasi**: 5 Bot (+1 baru "Sales Bandung") · 1.067 Conversation
  (88 grup, 58 takeover) · 18.157 Message (+7.903) · 37 AccessControl · 34 SlaExclusion.
  Pesan terbaru 23 Jun 22:07 WIB — sinkron penuh dengan Mongo.
- Bot baru tetap DISCONNECTED → perlu scan QR. Lihat ADR `decisions/010`.

---

## 2026-06-20 — Migrasi data produksi Mongo → Postgres (sekali jalan)

**Trigger**: user minta seed sistem baru (PG) dari sistem lama (Mongo) — bawa status
blacklist/SLA/takeover + chat 7 hari terakhir. Keduanya jalan berdampingan di NAS.

- **Eksekusi prod terverifikasi**: 4 Bot · 970 Conversation (58 takeover, 78 grup) ·
  10.254 Message · 37 AccessControl · 14 SlaExclusion. Target mulai KOSONG.
- **Skrip baru**: `deploy/migrate/` (dump-mongo.sh, migrate-from-mongo.mjs, README.md).
  Importer = ESM + Prisma, dijalankan DI DALAM `wabot-app-prod` dari `/app`.
- **Insert langsung via Prisma** (bukan handler WA) → tak memicu auto-reply/SLA retroaktif.
- **TIDAK dimigrasi**: session Baileys (→ 4 bot scan QR ulang), WHITELIST (blacklist-only),
  ConversationMemory lama, file media fisik (hanya path).
- Akses produksi: SSH `nas` + `echo "cctv1234" | sudo -S /usr/local/bin/docker ...`.
- Doc: ADR `decisions/010-migrasi-data-mongo-ke-postgres.md`.

---

## 2026-06-20 — Fix: Salam harian di-skip untuk grup

**Trigger**: screenshot grup "test test 2" menerima bubble greeting harian dari bot.

- **Root cause**: gate salam harian (`auto-reply.ts` `canGreetToday`) tak memfilter
  `conversation.type`. Begitu grup lolos gate mention (`groupMentionEnabled && isMentioned`),
  greeting personal ikut terkirim sebagai bubble terpisah sebelum balasan AI.
- **Fix**: tambah guard `conversation.type === "DIRECT"` pada kondisi greeting. Grup
  kini hanya menerima balasan @mention, tanpa sapaan harian. Chat DIRECT tak berubah.
- Doc: `modules/ai-reply.md` poin #9 diperbarui (greeting hanya DIRECT).

---

## 2026-06-19 — Refactor: Scoring transkrip — hardening korektnes, korup-proof, skala

**Trigger**: architecture-review modul scoring → 2 bug korektnes + 1 hidden coupling + risiko skala.

**Korektnes**:

- **Proteksi ground truth**: `scoreConversation` kini SKIP percakapan yang sudah dikoreksi
  manusia (`scores.correctedBy`) — re-score (`scoreRecent`/tombol "Nilai semua") tak lagi
  menimpa koreksi & snapshot `scores.ai`. Sebelumnya sekali "Nilai semua" menghapus seluruh
  koreksi 30 hari + merusak `/api/scoring/eval`.
- **Bedakan Bot vs Operator**: `turns.ts` baca `Message.metadata.source` → label turn
  `Bot` (AI) vs `Agen` (operator manual) vs `User`. Transkrip ke LLM & UI ikut bedakan.
- **Cakupan konsisten**: `scoreRecent`/`backfillUnscored` kini filter `type:"DIRECT"`
  (selaras dengan list "belum dinilai") — grup tak lagi dinilai sebagai chat sales.
- **Transparansi segmen**: skor simpan `segment {scored,total,partial}`; UI tampilkan badge
  "Menilai N/M pesan" bila hanya segmen akhir yang dinilai.

**Maintainability — hidden coupling**:

- **Sumber kebenaran tunggal** `src/lib/scoring/schema.ts` (`readStoredScore`, `OUTCOMES`,
  `KPI_DIMS`, `kpiFlags`, normalisasi). Semua pembaca (transcripts, detail, eval, leaderboard,
  agents, funnel, trends, scorer) lewat helper ini — hapus cast `scores as Record<string,unknown>`.

**Skala**:

- **Relasi 1-1 `Conversation ↔ TranscriptScore`** (+FK, migration `transcript_score_fk`):
  filter "belum dinilai" via DB (`transcriptScore: { is: null }`), buang pola `notIn:[semua id]`.
- **Batch ber-cap** concurrency 4 (`scoreMany`) + **mode async** `/api/scoring/cron?async=1`
  → tombol "Nilai semua" balas cepat, hindari timeout proxy.

**Kalibrasi terlihat**: panel **Akurasi AI** (MAE/bias/kecocokan outcome) di dialog Prompt.

---

## 2026-06-19 — Feature: Export-to-Call CRM SmartJMP (Phase 2 dari ADR 009)

**Trigger**: lanjutan Phase 1 — port penuh fitur Export-to-Call dari project lama `chatbot`.

**Backend** (`src/lib/crm/`):

- `config.ts`: base URL SmartJMP (`SMARTJMP_API_BASE`), endpoints (CRM_CALL_CREATE,
  CRM_ACCOUNT_LIST, CRM_ACCOUNT_LOOKUP), CRM_CONFIG, `resolveUserCrmToken` (decrypt key user
  → fallback `CRM_CALL_API_KEY` → `MISSING_CRM_KEY` 412), parser response/account, stripEmoji.
- `call-export.ts`: `exportConversationToCrmCall` — ambil `Message` (ids/dateFilter), format
  Keterangan `[HH:mm] Pengirim: isi` (WIB, tanpa emoji), multipart ke CRM_CALL_CREATE +
  Bearer, lampirkan foto dari `MEDIA_DIR` (max 10, jpeg/png), parse `Status==='Sukses'`.

**Routes**: `POST /api/conversations/[id]/export-crm-call` (single), `POST /api/crm/export-call/bulk`
(sequential, max 50), `GET /api/crm/active-sessions` (session per tanggal, groupBy Message),
`GET /api/crm/accounts` (proxy dropdown), `POST /api/profile/crm-key/test` (validasi via lookup).

**Frontend**: halaman `/dashboard/export-call` (`ExportCallClient` — filter bot/tanggal/callType,
daftar session, export bulk) + nav item "Export Call" (OPERASI, pageKey gated, + PAGE_OPTS akun).
Modal `CrmCallExportModal` di Chat (account search, subject, purpose, type) dipicu tombol di
header `MessageThread` (`onExportCall`, export pesan termuat). Tombol "Test koneksi" di kartu CRM
key profil.

**Env**: `.env` + `SMARTJMP_API_BASE` (production intranet), `CRM_ORGANISASI_KODE`, `CRM_CALL_API_KEY`.

**Catatan port**: native `fetch`+`FormData`+`Blob` (bukan axios/form-data); Mongo `ChatLog`→Prisma
`Message`, tanpa model `CRMAccount` (account via dropdown manual saja). `tsc` bersih.

---

## 2026-06-19 — Feature: CRM Key per-user + redesign sidebar profil (Phase 1 dari ADR 009)

**Trigger**: User minta sidebar profil dibuat seperti project lama `chatbot` — kartu STATUS BOT

- popover UserMenu (identitas, chip CRM Key, Profil Saya, Logout). CRM Key dipakai fitur
  Export-to-Call (di-PLAN, belum dibuat). Lihat `decisions/009-crm-export-call.md`.

**Yang dibuat (Phase 1)**:

- `src/lib/crypto.ts` (baru): AES-256-GCM `encrypt/decrypt/looksEncrypted`, key dari
  `ENCRYPTION_SECRET` (base64 32 byte).
- `User.crmApiKey` + `crmApiKeyUpdatedAt` (migrasi `20260619100000_user_crm_key`, additive).
- `GET /api/auth/me`: tambah `hasCrmApiKey` + `crmApiKeyUpdatedAt`.
- `PUT/DELETE /api/profile/crm-key` (set terenkripsi / hapus).
- `sidebar.tsx`: kartu `StatusBotCard` (fetch `/api/bots`, hitung `status==="CONNECTED"`,
  refetch 30s) + komponen `UserMenu` (popover ke atas) menggantikan tombol Keluar standalone.
  Dot avatar amber bila CRM key belum diatur. Prop `user` kini bawa `role`.
- `profile-client.tsx`: kartu "Integrasi CRM" — set/hapus key + status terpasang.
- `.env`: `ENCRYPTION_SECRET` terisi (generated). `.env.example`: + placeholder & catatan Phase 2.

**Phase 2 (RENCANA, belum)**: Export-to-Call (service SmartJMP HTTP + bulk page + modal chat +
`/api/crm/*`). Detail lengkap di ADR 009. Butuh env `SMARTJMP_API_BASE`, `CRM_CALL_API_KEY`.

**Verifikasi**: `tsc` bersih (kecuali noise `.next/`). Round-trip enkripsi diuji OK.
⚠️ Restart dev server agar Prisma client baru (kolom crmApiKey) kebaca (DLL terkunci saat generate).

---

## 2026-06-19 — UI: rampingkan Pengaturan, prompt penilaian & batch-skor pindah ke Transkrip

**Trigger**: User minta reduksi fitur di halaman Pengaturan — hapus Knowledge Base &
editor Prompt Penilaian AI dari sana; pindahkan prompt ke halaman Transkrip; tambah
tombol "Nilai semua" (batch) seperti "Hitung sekarang" di Funnel.

**Yang berubah**:

- `settings-client.tsx`: kini **hanya daftar blokir**. Section Knowledge Base & komponen
  `ScoringPromptSection` dihapus dari UI (state/fetch terkait ikut dibuang). Container
  diperkecil `max-w-3xl`. Backend `/api/knowledge` & `/api/scoring/prompt` TIDAK disentuh.
- `perf/scoring-prompt-dialog.tsx` (baru): editor prompt penilaian per-role (GET/PUT
  `/api/scoring/prompt`), pola modal sama dgn `score-correct-dialog`.
- `transcript-score-client.tsx`: toolbar admin tambah tombol "Prompt" (buka dialog) +
  "Nilai semua" (`scoreAll` → `POST /api/scoring/cron?days=<range>&limit=200` → refetch).
  Mirror persis tombol batch di `FunnelClient`.

**Catatan**: knowledge/RAG backend tetap gated `AI_RAG_ENABLED` (lihat `rag.md`). Prompt
penilaian masih default bila belum di-set. `tsc` bersih (kecuali noise `.next/` generated).

---

## 2026-06-19 — RBAC: ganti fail-open halaman dengan flag `allPagesAccess`

**Trigger**: User minta akses halaman operator dibuat seperti akses bot (switch "semua",
kalau OFF pilih satu-satu) — "jangan kosong = semua".

**Yang berubah**: kolom `User.allPagesAccess Boolean @default(true)` + migrasi
`20260619000000_all_pages_access` (backfill: operator dgn `allowedPages` non-kosong → `false`).
`session.canAccessPage`, `sidebar.canSee`, `dashboard/layout.tsx`, API users (create/patch +
select), `/api/auth/me`, `accounts-client` (switch + chip). Detail di `rbac.md`. ⚠️ Dev server
perlu restart agar Prisma client baru kebaca (DLL terkunci saat `generate`).

---

## 2026-06-19 — Feature: Daily Report API (export N8N, port dari project lama)

**Trigger**: User minta terapkan `/api/reports/daily` (project lama `chatbot`) ke
project baru — output & cara export **sama persis**.

**Temuan**: project lama bedakan AI vs Operator (kolom Takeover) via
`ChatLog.metadata.source==='operator'`. Project baru: balasan AI & operator lewat
jalur sama (`sock.sendMessage`→echo→`messages.upsert`) **tanpa penanda**.

**Yang dibuat**:

- `src/lib/baileys/operator-origin.ts` (baru): registry `waMessageId` operator di
  globalThis (pola singleton decisions/003).
- `bot-send.ts`: `sendText`/`sendMedia` catat id pesan terkirim → `markOperatorSent`.
- `message-store.ts`: saat persist echo OUTBOUND, `takeOperatorSent` → set
  `metadata.source='operator'`.
- `src/lib/reports/daily-report.ts` (baru): `generateDailyReport` — port logika lama
  ke Prisma/Message (WIB boundary, pairing user↔reply, exclude grup + SlaExclusion,
  sort botName→waktu). Kolom sama persis.
- `src/app/api/reports/daily/route.ts` (baru): GET, auth `CRON_API_KEY` (header
  `X-API-Key` / `?apiKey=`), output **array polos** (N8N-compatible).

**Keputusan user (AskUserQuestion)**: takeover akurat (tambah penanda) + exclude grup
& Abaikan SLA.

**Verifikasi**: `tsc` bersih (sisa error pre-existing modul sales). Penanda operator
hanya untuk pesan BARU (data lama → kolom Bot Reply). Wajib isi `CRON_API_KEY` di `.env`.

---

## 2026-06-18 — Investigasi lanjut: tambah rbac.md, media-utils.md, update ai-layer0.md

Tiga komponen signifikan belum terdokumentasi setelah audit pertama:

- **`modules/rbac.md`** — RBAC multi-user: `session.ts` (guard + filter bot/halaman),
  `auth.ts` (JWT+bcrypt), `/api/users/`, `accounts-client.tsx`. Pola `botIdFilterFor`
  dan `allowedPages` fail-open didokumentasikan.
- **`modules/media-utils.md`** — dua Baileys I/O helper: `audio.ts` (transcode WebM →
  OGG/Opus via ffmpeg-static, streaming stdin/stdout) + `avatar.ts` (cache foto
  profil, LID→PN resolve, TTL 24 jam, negative cache, fire-and-forget).
- **`modules/ai-layer0.md` diupdate** — bagian L3 (`tools.ts`): `AI_TOOLS` + `logAiAction`
  (audit ke `AiActionLog`, swallow error, fondasi MCP).

INDEX.md diupdate dengan kedua modul baru.

---

## 2026-06-18 — Audit map/ + tambah modul export & scheduler

Audit rutin setelah Wave 2–8. Dua modul kodebase belum terdokumentasi:

- **`modules/export.md`** — `src/lib/export/csv.ts` (CSV native + UTF-8 BOM, tanpa dependency)
- **`modules/scheduler.md`** — `src/lib/scheduler.ts` (background jobs: scoring batch + insight, idempoten via `globalThis.bgJobs`)

INDEX.md diupdate: entry peta cepat untuk kedua modul ditambahkan.

---

## 2026-06-18 — Fix: BlockMenu solid + scope jadi "pindah" (radio)

Dua keluhan: menu blokir transparan/jelek, & scope tak bisa turun dari GLOBAL ke
PER_BOT.

- **Transparan**: `BlockMenu` dropdown pakai `.panel` (75% surface + blur) → ganti
  ke solid `bg-surface` + `border-line` + `shadow-2xl` (pola dropdown `Select`).
- **Bug scope**: POST dulu idempoten & tak hapus scope lawan → dari "Semua bot"
  (GLOBAL) pilih "Hanya bot ini" tak berefek (GLOBAL menang). Kini POST = **pindah
  scope**: pilih GLOBAL hapus semua PER_BOT nomor itu; pilih PER_BOT hapus GLOBAL.
- Logika gate/matching tak berubah. tsc bersih.

---

## 2026-06-18 — UI: blacklist dari header tampil 1 baris (LID+PN digabung)

Blokir 1 nomor dari header chat membuat 2 entri AccessControl (LID + PN) → di
settings tampak 2 baris membingungkan (LID = angka panjang tak dikenali). Keputusan
user: **tetap 2 entri** (matching paling aman), **rapikan tampilan**.

- `conversations/[id]/blacklist` POST: `note` kini = PN ternormalisasi (sebelumnya
  `name ?? phone`) → kunci gabung yang unik + jadi label nomor asli. Fallback nama
  bila PN belum ter-resolve.
- `settings-client.tsx`: entri ber-`note`+scope+bot sama digabung jadi 1 baris
  (`blockRows`), label = `note`, hint scope ("· semua bot" / nama bot), "Hapus"
  hapus semua id grup (`delGroup`). Entri manual (note null) tetap sendiri.
- Hanya UI + metadata `note`; logika matching gate tak berubah. tsc bersih.
- Catatan: entri LAMA hanya tergabung bila note-nya identik (umumnya ya). Bila tak
  tergabung, hapus & blokir ulang.

---

## 2026-06-18 — Feature: menu "Transkrip Ter-skor" (master-detail)

Aktifkan tab Transkrip (sebelumnya stub). Pakai data skor yang ADA (composite + 4 KPI

- outcome + reasoning + koreksi) — tanpa migrasi, tanpa skor ulang massal.

**Backend** (botFilterFor/botIdFilterFor, resolveRange):

- `GET /api/scoring/transcripts` — daftar terfilter+paginasi (botId/outcome/flagged/q/
  limit/offset); join Conversation+Bot; flags = KPI<3.
- `GET /api/scoring/transcripts/[conversationId]` — detail `{ score, conversation, messages[500] }`.

**Frontend**:

- `transcripts/page.tsx` → render `TranscriptScoreClient` (ganti stub).
- `components/perf/transcript-score-client.tsx` (baru): master-detail 1 halaman —
  toolbar (TimeRangeFilter/AgentFilter/Select outcome/toggle flagged/cari), daftar kiri
  (kartu + "Muat lebih" + auto-select, `?c=` shareable), detail kanan (panel skor 4 KPI
  +composite+reasoning, "Skor ulang"=POST /api/scoring, "Koreksi" admin=ScoreCorrectDialog),
  transkrip chat read-only ringan (teks+media via `/api/media/[id]`, tak impor chat-client).
  Responsif: mobile daftar→detail (← Daftar).

**Verifikasi**: `tsc` bersih + `npm test` 5/5.

## 2026-06-18 — UI: modal "Tambah User" seragam dengan "Tambah Bot"

Form buat user yang sebelumnya inline (card 4 kolom di atas tabel) diganti jadi
modal, mengikuti pola "Tambah Bot Baru" agar konsisten. Tombol "Tambah User"
dipindah ke kanan header halaman (pemicu modal).

- `accounts-client.tsx`: form inline → modal (`modal-overlay` + `modal-pop`,
  header ikon user + aksen gradient atas + footer `bg-bg-soft/50`). Role pakai
  `Select` bertema (bukan native `<select>`). State create dipindah konteks modal
  - `resetCreateForm()` saat sukses/tutup.
- Hanya UI/layout — endpoint `/api/users` & logika RBAC tak berubah.
- `EditUserModal` dibiarkan apa adanya (sudah modal; di luar scope permintaan).
- tsc bersih.

---

## 2026-06-18 — Feature: tombol Blokir AI di header chat (reuse AccessControl)

Operator ingin mematikan auto-reply AI untuk satu nomor langsung dari header chat.
**Keputusan: TIDAK bikin sistem baru & TIDAK gabung ke SLA.** Ada 3 "blacklist"
berbeda — `SlaExclusion` (sembunyikan dari antrian "Belum Dibalas", beda tujuan),
`AccessControl` (blokir AI balas — INI yang dipakai), dan opsi bikin baru (ditolak).
Tombol header cuma shortcut ke `AccessControl` scope PER_BOT.

- **LID/PN**: gate auto-reply cek `conversation.remoteJid` (bisa `@lid`) sedangkan
  header punya `phoneNumber` (PN) — digit beda. Solusi `conversationIdentifiers()`
  cakup KEDUA bentuk; blokir & cek lewat keduanya agar konsisten.
- `access-control.ts`: ganti `isAllowed` → `isConversationBlocked(conv)` +
  `buildBlockedChecker(botIds)` (batch, hindari N+1) + `conversationIdentifiers()`.
- `auto-reply.ts` gate #4 pakai `isConversationBlocked`.
- `ConversationView.blocked` (diisi via checker di list/search/page/single GET) —
  ini sekaligus menutup error tsc "blocked" yang dicatat di entri sebelumnya.
- Endpoint baru `POST|DELETE /api/conversations/[id]/blacklist` (auth sesi, DIRECT
  saja, idempoten via `createMany` selektif; DELETE hanya hapus PER_BOT bot itu).
- UI: tombol "Blokir AI"/"Diblokir" di header (DIRECT only, warna `danger`).

**Lanjutan (scope picker)**: tombol header jadi dropdown `BlockMenu` — pilih
"Hanya bot ini" (PER_BOT) atau "Semua bot" (GLOBAL). POST terima `{scope}` (idempoten,
tak hapus scope lain); DELETE = lepas penuh (GLOBAL + PER_BOT bot ini). Checker kini
kembalikan `BlockScope|null` (GLOBAL menang) + `conversationBlockScope`; `ConversationView`
tambah `blockScope`. UI tandai scope aktif dgn centang.

**Catatan**: TANPA migrasi/perubahan schema (reuse model). `tsc` bersih.

---

## 2026-06-18 — Hardening lanjutan AI layers (scheduler, eval, z-score, fallback, test)

Terapkan rekomendasi pasca-audit (kecuali ingest KB — KB akan di OpenWebUI built-in):

- **RAG di-scope ke customer**: grounding RAG dilepas dari `scorer.ts` (scoring fokus
  menilai; L2 tetap di auto-reply). KB di-handle OpenWebUI.
- **#2 Scheduler in-process** `src/lib/scheduler.ts` (`startBackgroundJobs` di `server.ts`):
  `backfillUnscored` + `runInsightDetection` berkala (`SCORING_EVERY_MS`, default 6 jam) +
  audit. Endpoint cron/insights dual-auth tetap untuk manual/eksternal.
- **#1 Eval kualitas** `GET /api/scoring/eval` (admin): MAE/bias AI vs koreksi manusia
  (`scores.ai`) + kesesuaian outcome. Ditampilkan ringkas di header Peringkat.
- **#4 L5 z-score** `detector.ts`: penurunan dianggap nyata bila ≥ lantai absolut DAN
  ≥ Z·stdev (kurangi alarm palsu).
- **#6 L0 fallback provider**: `OpenWebUIProvider` terima `name`; daftar provider
  "fallback" bila `AI_FALLBACK_BASE_URL` di-set (+`AI_FALLBACK_PROVIDERS`).
- **#5 Uji ketahanan L4**: `src/lib/ai/security.test.ts` (node:test via tsx) — fence
  menetralkan delimiter, scrub buang token kontrol/fence. Script `npm test` (5/5 lulus).

**Catatan**: file-file ini `tsc` bersih. ⚠️ Ada error tsc dari fitur paralel "blocked"
di `ConversationView`/`toConversationView` (`conversations/route.ts`, `search`, `chat/page`,
`types.ts`) — bukan dari perubahan ini.

---

## 2026-06-18 — Feature: AI transcript scoring memenuhi 6 lapisan (L0–L5)

Audit lapisan AI → tutup gap untuk jalur scoring. **Fase 1 (tanpa migrasi):**

- **L1 validasi**: `scorer.ts` +`ScoreResultSchema` (zod, coerce) `safeParse` (log bila tak sesuai).
- **L1 human-in-the-loop**: `PATCH /api/scoring/[conversationId]` (admin) tulis koreksi ke
  `scores` JSON (snapshot AI di `scores.ai` + `correctedBy`/`correctedAt`) → agregasi pakai
  nilai terkoreksi otomatis. UI `score-correct-dialog.tsx` + tombol "Koreksi" di `agent-client`.
- **L2 grounding**: `scorer.ts` bila `AI_RAG_ENABLED` panggil `retrieveContext` → rubrik/SOP
  jadi acuan + reasoning bisa sebut `[n]`.
- **L4**: `memory.ts` fence tiap pesan user history (tutup gap injection riwayat);
  `security.ts` `scrubOutput` buang token kontrol/fence; INSTRUCTION scorer dipertegas.

**Fase 2 (butuh migrasi):**

- `prisma/schema.prisma`: +`AiActionLog`(+enum `AiActor`), +`Insight`(+enum
  `InsightSeverity`/`InsightState`). **Jalankan `npx prisma migrate dev --name ai_layers`**
  (stop dev dulu — DLL EPERM).
- **L3 (pragmatis)**: `src/lib/ai/tools.ts` registry tool berizin (RBAC) + `logAiAction()`;
  audit ditulis di `POST /api/scoring`, `/scoring/cron`, `/insights/run`. (MCP penuh sengaja TIDAK dibuat.)
- **L5**: `src/lib/insights/detector.ts` (`runInsightDetection`) — deteksi DETERMINISTIK
  (score_drop & compliance_drop 7h vs 8–30h, dedup 24j) + narasi 1 kalimat dari AI (opsional).
  Endpoint `POST /api/insights/run` (dual-auth), `GET /api/insights` (RBAC), `PATCH /api/insights/[id]` (ACK).
  Dipicu harian di `monitor.ts` (setelah snapshot). Banner Insight di `dashboard-live-client`.

**Verifikasi**: `tsc` bersih untuk semua file ini KECUALI `prisma.insight`/`aiActionLog`
(hilang setelah `prisma generate`) + artefak stale `.next/types`. L5 memutuskan deterministik;
AI hanya menarasikan.

---

## 2026-06-18 — Feature: foto profil (avatar) WhatsApp di percakapan

**Trigger**: avatar sidebar/header hanya inisial/ikon → tampilkan foto profil asli.

**Temuan Baileys**: `sock.profilePictureUrl(jid,'preview'|'image',timeoutMs)` →
URL CDN (undefined bila tak ada/privasi); URL **kedaluwarsa** → unduh & cache byte.
`contacts.update` kirim sentinel `imgUrl:'changed'|'removed'` saat foto berubah.

**Perubahan kode**:

- `prisma/schema.prisma` +`Conversation.avatarPath`/`avatarUpdatedAt` · migrasi
  `20260618080000_conversation_avatar` (applied).
- `src/lib/baileys/avatar.ts` (baru): `refreshAvatar()` (profilePictureUrl →
  fetch → `saveMediaBuffer` `avatar-<id>.jpg` → update; undefined → path null +
  negative-cache) + `avatarStale()` (TTL 24 jam).
- `src/lib/baileys/message-store.ts`: setelah upsert, fire-and-forget refresh
  avatar (live saja, throttled TTL).
- `src/lib/baileys/bot-manager.ts`: `persistContacts` — jangan simpan sentinel ke
  `imgUrl` (hanya URL http / null saat 'removed'); saat `changed/removed` →
  `refreshAvatar` conversation terkait.
- `src/app/api/conversations/[id]/avatar/route.ts` (baru): serve file (auth + cache).
- `src/lib/types.ts`: `ConversationView` +`avatarUrl` (`?v=` cache-bust).
- `src/components/chat-client.tsx`: `ConvAvatar` render `<img>` (onError →
  fallback inisial/ikon). Otomatis di sidebar & header.

**Verifikasi**: `tsc` bersih (selain artefak stale `.next/types`). ⚠️ Kolom DB baru
→ stop dev → `npx prisma generate` → restart.

---

## 2026-06-18 — Feature: tab "Funnel" (corong + outcomes) + gabung Tren ke Laporan Balasan

**Gabung Tren**: tab Tren dihapus (page+`trend-client`); inti compliance harian
dipindah ke Laporan Balasan (tiap baris tren harian +% kepatuhan). `BotPerformanceSnapshot`
& `/api/sla/snapshot` dibiarkan (monitor masih isi, tanpa UI khusus).

**Funnel**: 1 dimensi AI baru `outcome` (di `scores` JSON, tanpa migrasi) —
`scorer.ts` minta AI klasifikasi `ordered|quoted|declined|referred|fizzled|info_only|
awaiting|unknown` (dinormalisasi). Endpoint `GET /api/scoring/funnel` (botFilterFor,
range via resolveRange): conversations/engaged dari jumlah pesan (`message.groupBy`,
engaged ≥3 masuk & ≥3 keluar), quoted/ordered & donut dari outcome; +biggestLeak.
UI: `charts.tsx` +`FunnelBars`/`Donut`; `funnel-client.tsx` + page (corong 4 tahap +
tahap bocor + donut Hasil Percakapan + tombol admin "Hitung sekarang" → `POST
/api/scoring/cron`). Tab "Tren"→"Funnel".

**Catatan**: outcome terisi saat (re)score → skor lama masuk "Lainnya" sampai
"Hitung sekarang". `tsc` bersih untuk file ini. ⚠️ Error PRE-EXISTING dari kerja
paralel (avatar: `avatar.ts`/`message-store.ts` butuh `prisma generate`) + artefak
stale `.next/types` — bukan dari perubahan ini.

---

## 2026-06-18 — Feature: kirim voice note (ptt) dari dashboard

**Trigger**: bisa kirim pesan suara ke WhatsApp dari halaman percakapan.

**Temuan**: Baileys dukung voice note via `{ audio, ptt:true, seconds }` (Message.d.ts),
TAPI tak transcode. WA voice note butuh OGG/Opus; `MediaRecorder` Chrome hasilkan
WebM/Opus → perlu transcode server.

**Perubahan kode**:

- Dependency baru: `ffmpeg-static` (transcode; tak ada cara native).
- `src/lib/baileys/audio.ts` (baru): `toVoiceOgg(buf)` — spawn ffmpeg (stdin/stdout
  pipe) → OGG/Opus mono 48k 32k.
- `src/lib/baileys/bot-manager.ts`: `sendMedia` +opts `{ptt, seconds}` → audio
  `ptt:true` + `seconds`.
- `src/app/api/conversations/[id]/send-media/route.ts`: terima `ptt`/`seconds`;
  bila ptt → transcode (best-effort, fallback kirim mentah) + mimetype ogg.
- `src/components/chat-client.tsx`: rekam via `MediaRecorder` (tombol mic muncul
  saat input kosong), bar "Merekam… mm:ss" (Batal/Selesai), stage hasil sebagai
  voice + preview `AudioNote`, kirim dgn `ptt=1`+`seconds`. Cleanup mic saat unmount.

**Tanpa migrasi**. Echo voice note bot tercatat sbg AUDIO → tampil di thread pakai
`AudioNote`. **Verifikasi**: `tsc` bersih (selain artefak stale `.next/types`).

---

## 2026-06-18 — Change: hapus tab "Tak Dibalas" (dead-air) dari Performa

Rancu dengan "Belum Dibalas" di dashboard (nama mirip, fungsi beda). User pilih
hapus tab Performa-nya. Dibuang: tab di `perf-tabs.tsx`, halaman
`app/dashboard/performance/dead-air/`, komponen `perf/dead-air-client.tsx`.
**Backend `/api/sla/dead-air` TETAP** — masih dipakai dashboard untuk badge hitungan
dead-air. (Monitor/sweep dead-air tak berubah.)

---

## 2026-06-18 — Feature: filter waktu Performa — "Hari ini" + Custom (date-range picker)

**Trigger**: tambah preset "Hari ini" & rentang tanggal custom (date picker) di filter
Performa, meniru project lama.

**Backend**: helper `lib/perf-range.ts` `resolveRange(url,{defaultDays,maxDays})` —
prioritas `?from=YYYY-MM-DD[&to=]` (WIB) lalu fallback `?days=N`; balas `{since,until,days}`.
Dipakai di `scoring/leaderboard`, `scoring/agents/[botId]`, `sla/reply-report`,
`sla/snapshot` (where `gte:since, lte:until`). `dailySeries` (trends.ts) kini anchor
ke `untilMs` agar tren rentang lampau benar.

**Frontend**: `perf/filters.tsx` `TimeRangeFilter` baru (Hari ini · 7/30/90 · Custom)

- helper `rangeQuery`/`rangeLabel`/`ymd` + multi-param setter. Komponen baru
  `perf/date-range-dialog.tsx` (kalender mandiri, tanpa date-fns/lucide, token tema,
  preset cepat + pilih rentang). Klien (leaderboard/agent/reply-report/trend) meneruskan
  rentang via `rangeQuery` & header pakai `rangeLabel`; navigasi antar-halaman preserve param.

**Catatan**: `tsc` bersih untuk semua file ini. ⚠️ Ada 1 error PRE-EXISTING di
`conversations/[id]/send-media/route.ts` (`Buffer<ArrayBufferLike>` vs `ArrayBuffer`)
dari kerja paralel — bukan dari perubahan ini.

---

## 2026-06-18 — UI+Fix: Laporan Balasan tier 3-warna + pemilih bot bertema

- `sla/reply-report`: tambah tier **cepat/mulai lambat/terlambat** (vs ambang SLA)
  di `summary`/`daily`/`byBot`; buang `p95Ms` (pakai `getSlaThresholds`, drop
  `percentile`). Sebelumnya hanya fast/breach → "Mulai Lambat" tak pernah muncul.
- `reply-report-client`: KPI 4 (Kepatuhan/Cepat/Mulai Lambat/Terlambat) + bar harian
  3-warna + legenda; tabel per-bot kolom Cepat/Mulai Lambat/Terlambat (tanpa p95).
- `perf/filters.tsx` `AgentFilter`: native `<select>` → `Select` bertema (popover).

---

## 2026-06-18 — Feature: lengkapi & poles halaman Performa (kecuali scored transcript)

**Trigger**: lengkapi semua tab Performa pakai referensi project lama, UI/UX modern,
bahasa sederhana. Cakupan: 4 tab existing + tab **Tren** baru. **Funnel/Outcomes/
Sentimen DITUNDA** (butuh dimensi AI baru, sebucket scored transcript).

**Backend (aditif, tanpa migrasi — data sudah ada)**:

- `scoring/leaderboard`: +`kpis` (teamComposite/conversationsScored/medianResponseMs/
  botsNeedingAttention) + per baris `medianResponseMs`/`trend[]`/`needsAttention`/`role`.
- `scoring/agents/[botId]`: +`kpiTrend` (tren harian per dimensi) +`rtDistribution`
  (bins+pastSla via `BUCKET_LOWER_SEC`, median/p90/slowest). Helper `lib/scoring/trends.ts`.
- `scoring` POST: **fix celah RBAC** (cek botId percakapan vs `botIdFilterFor` → 403).
- `sla/reply-report`: +param `botId` (hormati RBAC) + `botName` di byBot/slowest.
- `sla/dead-air`: filter `RESOLVED` + `botName`. `sla/snapshot`: +`botName`.

**Frontend**:

- `charts.tsx`: +`scoreTone()` +`RtBars` (dipakai), `Sparkline` kini terpakai.
- `perf/perf-tabs.tsx`: label sederhana + tab **Tren**.
- Rombak `leaderboard-client` (KPI strip + sparkline + badge), `agent-client`
  (5 KPI+sparkline + distribusi RT + recent→chat), `reply-report-client`
  (AgentFilter + nama bot + balasan terlama), `dead-air-client` (filter status + nama bot).
- Baru: `perf/trend-client.tsx` + `app/dashboard/performance/trend/page.tsx`.

**Map**: `dashboard-ui.md`, `api-routes.md` diperbarui. **Verifikasi**: `tsc` bersih.
Tab Tren butuh `BotPerformanceSnapshot` terisi (otomatis ganti hari WIB / `POST /api/sla/snapshot/run`).

---

## 2026-06-18 — Feature: preview grup "Nama: pesan" + label hari sticky

**Trigger**: (1) preview sidebar grup tak menampilkan nama pengirim (ala WhatsApp);
(2) label pemisah hari belum benar-benar mengikuti scroll.

**Perubahan kode**:

- `prisma/schema.prisma` +`Conversation.lastMessageSender` · migrasi
  `20260618070000_conversation_last_sender` (applied).
- `src/lib/baileys/message-store.ts`: resolusi sender grup dipindah SEBELUM
  `conversation.upsert`; simpan `lastMessageSender` (grup: nama pengirim /
  "Anda" bila fromMe; DIRECT: null).
- `src/lib/types.ts`: `ConversationView` +`lastMessageSender` + mapper.
- `src/components/chat-client.tsx`: `convPreview()` → grup tampil
  `Nama: pesan`; `shortName()` ambil maks 2 kata pertama (nama depan). Label hari
  `DaySeparator` sticky-fix: `<section>` thread +`min-h-0` (kontainer scroll
  ter-constrain), chip `sticky top-2 z-20` + kontras lebih kuat.

**Verifikasi**: `tsc --noEmit` bersih; migrasi applied. ⚠️ `prisma generate` EPERM
(dev server kunci DLL) → user WAJIB stop dev → `npx prisma generate` → restart
(kalau tidak, `upsert` error & pesan baru tak tersimpan).

---

## 2026-06-18 — Fix: mention bot pakai nama lama setelah rename

**Bug**: rename bot di halaman Akun, tapi mention di grup masih nama lama ("andra").
Root cause: `botNameCache` (message-store) Map module-level tanpa invalidasi →
nama bot ter-cache selamanya per proses.

**Fix**: cache pindah ke `globalThis` (proses sama, instance modul beda — pola
decisions/003) + export `invalidateBotName(botId)`; route `PATCH /api/bots/[id]`
panggil saat `name` berubah. Mention BARU pakai nama baru (pesan lama tetap, sebab
mention diresolusi saat persist).

---

## 2026-06-18 — Fix: ambang SLA tak persist + diagram tak refresh; rename "Setting SLA"

**Bug 1 (persist)**: ubah menit → simpan → buka ulang nilai lama. Root cause: cache
`cachedThresholds` di `tracker.ts` module-level → custom server (monitor) & route
Next instance terpisah (decisions/003), `invalidateSlaThresholds()` cuma kena
instance route; cache TANPA TTL → tak pernah sembuh. **Fix**: pindah cache ke
`globalThis.slaThresholds` (satu proses, dibagi semua instance + monitor).

**Bug 2 (diagram)**: ubah ambang tak berdampak ke "Kecepatan Balas". Root cause:
`/api/sla` (compliance/distribusi dihitung server pakai thresholds) di-fetch sekali
saat mount. **Fix**: ekstrak `loadSummary()` + refetch di `onSaved` dialog (bareng
`loadPending`).

**UI**: tombol & judul dialog "Ambang" → **"Setting SLA"**.

---

## 2026-06-18 — Feature: reply/quote bubble + mention → nama (bot → @nama-bot)

**Trigger**: (1) bubble reply tak menampilkan kutipan pesan yang dibalas; (2) saat
bot di-mention, teks tampil `@70725864054986` (LID mentah) bukan `@nama-bot`.

**Perubahan kode**:

- `prisma/schema.prisma` +`Message.quotedId/quotedText/quotedSender` · migrasi
  `20260618060000_message_quoted` (applied).
- `src/lib/baileys/message-store.ts`:
  - `getContextInfo()` (unwrap → ambil contextInfo dari node konten apa pun).
  - `applyMentions()`: ganti `@<userpart>` → `@<nama>`. Bot (match `sock.user.id`/
    `.lid` via `botUserparts`) → nama bot (`botNameCached`); mention lain → resolusi
    nama (`resolveSenderName` by phone) bila ada. Mutasi `content.text` (preview &
    teks tersimpan konsisten).
  - `buildQuoted()`: preview pesan dibalas dari DB by `stanzaId` (fallback isi
    `quotedMessage`); `quotedSender` = nama bot bila `fromMe`, else `senderName`.
  - `jidToPhone()` helper (PN langsung / LID via mapping).
- `src/lib/types.ts`: `MessageView` +`quotedText/quotedSender` + mapper.
- `src/components/chat-client.tsx`: komponen `QuotedPreview` (aksen kiri + sender +
  preview) di atas konten bubble.

**Verifikasi**: `tsc --noEmit` bersih; migrasi applied. ⚠️ `prisma generate` EPERM
(dev server kunci DLL) → user stop dev → `npx prisma generate` → restart.

---

## 2026-06-18 — Fix+UI: dedup blacklist SLA + redesign dialog Ambang

**Bug**: klik "Abaikan" (blacklist cepat) dari kartu → entri kembar di dialog
Blacklist. Root cause: `POST /api/sla/exclusions` selalu `create` tanpa dedup.
**Fix**: idempoten — `findFirst` (identifier, scope, botId) → kembalikan yang ada
(200) bila sudah ada, baru `create` jika belum. Unique Postgres tak dipakai karena
`botId` NULL (GLOBAL) dianggap distinct. Plus guard in-flight di
`dashboard-live-client.tsx` (`blacklistingRef`) cegah balapan dua klik.

**UI**: `sla-threshold-dialog.tsx` didesain ulang — pita zona proporsional
(Cepat/Mulai lambat/Terlambat) + penanda menit di batas zona + stepper terpusat
ber-aksen warna. Tetap pakai token desain (brand/warn/danger).

**Catatan**: "Rata-rata Balas" (mean) vs "Median Balas" (p50) memang beda angka —
keduanya dari `vals` yang sama di `/api/sla`; mean tertarik outlier (balasan sangat
lambat), median tahan outlier. Bukan bug.

---

## 2026-06-18 — Feature: display name pengirim GRUP (konsisten dgn sidebar)

**Trigger**: di thread grup, pengirim tampil pakai pushName mentah ("andra"),
beda dgn sidebar yg resolve ke nama lengkap (Alvamitra). Nomor sama → nama beda.

**Perubahan kode**:

- `src/lib/baileys/display-name.ts`: ekstrak inti `pickName()` (Alvamitra→kontak→
  pushName) dipakai bersama DIRECT & grup; tambah cache Alvamitra in-memory by
  nomor (TTL 1 jam, +negatif) agar tak query DB prod tiap pesan; export baru
  `resolveSenderName()` (return nama, tanpa tulis DB). `resolveInitialName` kini
  pakai `pickName` (perilaku DIRECT tetap).
- `src/lib/baileys/message-store.ts`: helper `groupSenderPhone(msg, sock)`
  (participant/participantAlt → pnDigits, fallback `getPNForLID`); pesan grup masuk
  LIVE (`downloadMedia`) → `senderName` diresolusi via `resolveSenderName` sebelum
  `message.create`. History sync tetap pushName (hemat).

**Tanpa**: perubahan frontend (`MessageBubble` sudah render `senderName`), migrasi.

---

## 2026-06-18 — Feature: ambang SLA dinamis (UI) + blacklist SLA (UI) + section "Sedang Chat"

**Trigger**: meniru dashboard SLA project lama (`C:\Workspace\BogorCCTV\chatbot`):
admin set menit warning/breach via UI, blacklist percakapan dari SLA, plus section
"Sedang Chat".

**Temuan**: backend ambang (`SlaConfig` + `/api/sla/config`) & blacklist
(`SlaExclusion` + `/api/sla/exclusions`) SUDAH lengkap & admin-guarded — kurang UI.
Bug: `getPendingView`/`rehydratePending` tak filter exclusions.

**Perubahan kode**:

- `src/lib/sla/tracker.ts`: `getPendingView` skip `isExcluded` (read-path otoritatif,
  tutup bug rehydrate); tambah `getActiveView(botIds?)` untuk "Sedang Chat" (DIRECT
  ≤1 jam, bukan pending, bukan blacklist; take 50→max 24).
- `src/lib/types.ts`: +`SlaActiveItem`.
- `src/app/api/sla/pending/route.ts`: balas `{ pending, active, thresholds }`.
- `src/components/sla-threshold-dialog.tsx` (baru): stepper menit 1–60 → PATCH config.
- `src/components/sla-blacklist-dialog.tsx` (baru): kelola exclusions (list/add/delete).
- `src/components/dashboard-live-client.tsx`: lane 2-kolom (Belum Dibalas + Sedang
  Chat), tombol "Abaikan" per kartu, header "Ambang"/"Blacklist", gating admin via
  `/api/auth/me`.

**Map**: `sla.md`, `dashboard-ui.md`, `api-routes.md` diperbarui.

---

## 2026-06-18 — Change: SLA jam-kerja otomatis per-bot (hapus toggle global "Hanya jam kerja")

**Trigger**: User minta metrik SLA mengikuti jadwal jam kerja PER-BOT — bot dengan
`workingHours.enabled` ikut jam kerja, bot tanpa jadwal ikut wall-clock — bukan
toggle global yang menyamaratakan semua bot.

**Temuan**: perilaku per-bot **sudah ada di data**. `ResponseMetric.businessHoursMs`
dihitung per-bot saat tracking via `businessHoursBetween()`; untuk bot tanpa jam
kerja fungsi itu mengembalikan wall-clock penuh → `businessHoursMs === responseMs`.
Jadi "selalu pakai businessHoursMs" = persis perilaku per-bot yang diminta. Pending
lane (`getPendingView`) & monitor sudah selalu per-bot. **Tak ada perubahan backend.**

**Perubahan kode (frontend saja)**:

- `dashboard-live-client.tsx`: hapus state `businessHours` + checkbox header; fetch
  ringkasan selalu `?businessHours=1` (dep effect → `[]`); tambah caption
  "mengikuti jam kerja tiap bot".
- `perf/reply-report-client.tsx`: hapus `BusinessHoursToggle` + pembacaan param;
  selalu `businessHours=1` (dep → `[days]`).
- `perf/filters.tsx`: hapus fungsi `BusinessHoursToggle` (tak ada pemakai).
- Param `businessHours` di `/api/sla` & `/api/sla/reply-report` dibiarkan (default
  true) demi kompatibilitas; client tak lagi mengirim variasinya.

**Map**: `modules/sla.md` diperbarui (businessHoursMs per-bot + toggle dihapus).

---

## 2026-06-18 — Feature: display name percakapan berprioritas (Alvamitra > contact > pushName)

**Trigger**: User minta nama pengguna tampil di chat dgn urutan sumber jelas
(spec di chat.md). Riset Baileys contact/pushName + cek schema Alvamitra.

**Temuan data (cek prod via mysql2)**:

- `tb_data_pengguna` kolom asli `Nama_Depan/Nama_Belakang/Nomor_Telpon` (BUKAN
  `no_hp`); ada kolom `lid` tapi **KOSONG di semua 2787 baris** → match by NOMOR.
- Baileys `Contact`: `name` (address-book), `notify` (pushName); event
  `contacts.upsert/update` + `messaging-history.set.contacts`.

**Keputusan (ADR 008)**: rank `nameSource` (alvamitra>contact>pushname), fallback
nomor/JID di UI. Resolusi Alvamitra by phone, **bound 1x/percakapan** (cache di
`Conversation.name`).

**Perubahan kode**:

- `prisma/schema.prisma` +`Conversation.nameSource` · migrasi
  `20260618050000_conversation_name_source` (applied).
- `src/lib/phone.ts` (baru): normalisasi (`phoneCandidates` 62/0/polos).
- `external-db/alvamitra.ts`: `findNamaByPhone` (REPLACE spasi/-/+ di SQL, IN
  kandidat). **Diverifikasi vs prod**: 081617466671/+62.../62... → match "Admin".
- `baileys/display-name.ts` (baru): `resolveInitialName`, `upgradeConversationName`, rank.
- `baileys/message-store.ts`: panggil resolusi saat `nameSource===null`.
- `baileys/bot-manager.ts`: handler `contacts.upsert/update` + history `.set`
  → `persistContacts` (isi `WhatsAppContact`, upgrade nama via contacts.update).
- UI (`chat-client.tsx`): sudah pakai `name ?? phoneNumber ?? jidUser` (no change).

**File `map/` diupdate**: `decisions/008-display-name-priority.md` (baru),
`modules/display-name.md` (baru), `modules/external-db.md`, `INDEX.md`.

**Verifikasi**: `tsc --noEmit` bersih; migrasi applied; query Alvamitra teruji.
**`prisma generate` EPERM** (dev server kunci DLL) → **user wajib stop dev →
`npx prisma generate` → restart** sebelum tes (kolom `nameSource` + model
`whatsAppContact` belum ada di client runtime). Runtime WA end-to-end belum diuji.

---

## 2026-06-18 — UI: KPI dashboard + card antrean klik→buka percakapan

**Trigger**: User minta ganti KPI "Median/p95" + card "Belum Dibalas" buang preview
pesan & klik langsung buka percakapan terkait.

**Perubahan**:

- `/api/sla` summary +`todayConversations` (count Conversation `lastMessageAt ≥`
  tengah malam WIB, ikut botFilter).
- `dashboard-live-client.tsx`: KPI "Median Balas"→"Percakapan Hari Ini",
  "p95 Balas"→"Rata-rata Balas" (`avgMs`, lebih mudah dimengerti). Card antrean:
  buang preview `lastText`; href → `/dashboard/chat?c=<conversationId>`.
- `/api/conversations/[id]` +`GET` (satu `ConversationView`) — fallback auto-open.
- `chat-client.tsx`: baca `?c=` saat mount → buka percakapan (dari list awal atau
  fetch satuan). `openConversation` jadi `useCallback`.

**File `map/` diupdate**: `modules/api-routes.md`.

**Verifikasi**: file-file ini **bersih** di `tsc`. ⚠️ Ada 2 error tsc PRE-EXISTING di
`lib/baileys/display-name.ts` (`nameSource`) dari kerja paralel — `nameSource` ada di
`schema.prisma` tapi belum di Prisma Client → **wajib stop dev → `npx prisma generate`
→ restart** (DLL terkunci). Bukan dari perubahan ini.

---

## 2026-06-18 — UI: dashboard SLA di-upgrade meniru ops dashboard project lama

**Trigger**: User minta tingkatkan layout dashboard SLA, isi & layout seperti SLA
dashboard di `C:\Workspace\BogorCCTV\chatbot` (project lama).

**Referensi lama** (`frontend/app/(dashboard)/dashboard/page.tsx`): full-height tanpa
scroll halaman — header+PulseDot, KPI strip 4, chart "Kecepatan Balas" (legend +
3 stat box + histogram berwarna per-ambang), lane "Belum Dibalas" merah/all-clear
dengan tiles countdown + fullscreen "Fokus", lane "Sedang Chat".

**Diterapkan ke project baru** (pakai design-system token, BUKAN hardcode hex lama):

- `dashboard-live-client.tsx` rewrite: header + PulseDot status socket, KPI strip
  (Menunggu Dibalas / Kepatuhan SLA / Median / p95), chart 7 hari (legend + stat box
  - histogram diwarnai per bucket vs threshold — `BUCKET_LOWER_SEC` sejajar
    `percentile.ts` EDGES), lane "Belum Dibalas" tiles countdown live (pakai
    `displayedMs`/`ticking` yang sudah ada) merah/all-clear, fullscreen halaman +
    "Fokus" antrean (Fullscreen API, 2 ref). Ikon inline SVG (project tak punya lucide).
- `use-socket.ts` +`onConnectionChange` (non-breaking) → indikator "Tersambung".

**Tidak direplikasi**: lane "Sedang Chat" (tak ada endpoint chat aktif/idle di project
baru), dialog SLA threshold/exclusion (sudah jadi halaman Pengaturan terpisah),
"Chat Aktif"/"Percakapan Hari Ini" KPI (tak ada data volume).

**File `map/` diupdate**: `modules/dashboard-ui.md`.

**Verifikasi**: `tsc --noEmit` bersih; pola class token+opacity sudah ada precedent.
**Belum diverifikasi visual di browser** (butuh dev server + bot + data SLA).

---

## 2026-06-18 — Feature: koneksi DB eksternal MySQL (smartjmp + alvamitra)

**Trigger**: User mau hubungkan 2 DB lain (SmartJMP, Alvamitra) untuk data produk
dll, selain Postgres utama chatbot. Minta template, diisi via env.

**Keputusan (AskUserQuestion + ADR 007)**: keduanya **MySQL**, **read+write**.
Pakai driver `mysql2` (pool per DB), BUKAN Prisma multi-client (skema bukan milik
kita → tak perlu introspeksi). Postgres utama tetap Prisma.

**Yang dibuat**:

- `src/lib/external-db/mysql-pool.ts` — factory `getMysqlPool`, pool cache di
  `globalThis` (pola prisma/io, decisions/003), lazy + `namedPlaceholders`.
- `external-db/smartjmp.ts`, `external-db/alvamitra.ts` — pool + query TEMPLATE
  (tabel `products` contoh, wajib disesuaikan skema asli).
- `.env`/`.env.example` +`SMARTJMP_DATABASE_URL`/`ALVAMITRA_DATABASE_URL`.
- Dependency baru: `mysql2 ^3.22.5`.

**File `map/` diupdate**: `decisions/007-external-mysql-databases.md` (baru),
`modules/external-db.md` (baru), `INDEX.md`.

**Verifikasi**: `tsc --noEmit` bersih. Belum diuji koneksi nyata (butuh kredensial
asli + skema tabel sebenarnya).

**Pertanyaan**: skema asli SmartJMP/Alvamitra; perlu SSL/TLS?

---

## 2026-06-18 — Fix: counter "Belum Dibalas" beku (regresi tick) → tick aware jam-kerja

**Trigger**: User lapor badge mandek "6d", cuma berubah saat refresh → mengira socket
realtime mati.

**Root cause**: di perbaikan realtime sebelumnya, tick wall-clock lokal DIBUANG total
demi hindari divergensi → counter jadi beku antar-refetch (cuma naik tiap poll 60s).
Untuk item yang masih menunggu (di bawah ambang warning) memang tak ada event socket,
jadi tampak "stuck". Socket tidak mati — animasi naiknya yang hilang.

**Fix** (desain `ticking`, bukan `tier`):

- `getPendingView` kirim `elapsedMs` jam-kerja + `ticking` (bot dalam jam kerja).
  `SlaPendingItem.tier` → `ticking`. Route balikkan `thresholds` lagi.
- `dashboard-live-client.tsx`: tick 1s, `displayedMs = elapsedMs + (now - fetchedAt)`
  **hanya saat `ticking`** (beku di luar jam kerja, tak divergen). Tone dihitung client
  dari elapsed tampil vs thresholds.

**File `map/` diupdate**: `modules/sla.md` (Interface, Logika Inti realtime).

**Verifikasi**: `tsc --noEmit` bersih. Runtime belum diuji; perlu user lihat angka
naik per detik + kirim pesan baru utk cek refetch socket. Wajib restart/dev-rebuild.

**Catatan**: `src/lib/types.ts` sempat ter-revert sebagian (section SLA hilang) saat
kerja paralel fitur PN-LID — sudah ditambahkan ulang dengan desain `ticking`.

---

## 2026-06-18 — Feature: tampilkan nomor telepon (PN) dari LID di chat logs

**Trigger**: User minta nomor telepon asli dari LID (`@lid`) tampil di chat logs
menggantikan LID; riset dokumentasi Baileys + rancang best practice + terapkan.

**Riset Baileys (7.0.0-rc13)**:

- `key.remoteJidAlt` membawa PN saat `remoteJid` LID di chat non-grup
  (`decode-wa-message.js:180`) — sinkron, tanpa lookup.
- `sock.signalRepository.lidMapping.getPNForLID(lid)` (store auto-diisi saat
  pesan masuk, `decode-wa-message.js:19`) — fallback async.

**Keputusan (ADR 006)**: JANGAN ubah `remoteJid` (kunci routing/dedup/SLA).
Tambah `Conversation.phoneNumber` (display). Resolve: alt dulu, fallback mapping
fire-and-forget (pola = resolusi nama grup).

**Perubahan kode**:

- `prisma/schema.prisma` +`Conversation.phoneNumber` · migrasi
  `20260618040000_conversation_phone_number` (applied).
- `baileys/message-store.ts`: `pnDigits`, `pnFromAlt`, set saat create/update +
  fallback `getPNForLID`.
- `lib/types.ts`: `ConversationView.phoneNumber` + mapper.
- `components/chat-client.tsx`: `convNumber()` = `phoneNumber ?? jidUser`, dipakai
  di judul daftar & header.

**File `map/` diupdate**: `decisions/006-lid-to-pn-display.md` (baru),
`modules/chat-logging.md`.

**Verifikasi**: `tsc --noEmit` bersih; migrasi applied. **`prisma generate` gagal
EPERM** (DLL terkunci dev server) → **user wajib stop dev → `npx prisma generate`
→ restart** sebelum tes (jika tidak, persist pesan throw "Unknown arg phoneNumber").
Runtime end-to-end belum diuji.

**Catatan scope**: SLA pending & dead-air list masih tampil LID (sumber beda).

---

## 2026-06-18 — Audit sinkronisasi + perbaikan drift (api-routes, dashboard, modul baru)

**Trigger**: `/map-audit` menemukan drift besar; user minta terapkan semua rekomendasi.

**Temuan audit**:

- `api-routes.md` basi berat — hanya 6 endpoint padahal kode punya ~43 (sla, scoring,
  conversations subroute, users, knowledge, access-control, dll).
- `dashboard-ui.md` belum mencerminkan reorg IA: root `/dashboard` kini SLA live,
  bot pindah ke `/dashboard/bots`, hub `performance/*`.
- Domain besar tanpa modul: SLA, scoring, RAG, access-control.

**Yang dikerjakan** (via 4 Explore agent paralel → tulis dokumen):

- `modules/api-routes.md` — **rewrite penuh**: 3 bentuk auth (session/admin/X-API-Key
  cron), RBAC fail-open, semua endpoint per domain + efek samping non-obvious.
- `modules/dashboard-ui.md` — peta route→komponen pasca reorg, 3 grup sidebar, hub Performa.
- `modules/sla.md` — **baru**: human-handled gate, `globalThis.slaPending` instance-bridge,
  dua waktu (wall-clock/business-hours), monitor 30s, rehydrate, `trackMessage` routing.
- `modules/scoring.md`, `modules/rag.md`, `modules/access-control.md` — **baru**.
- `INDEX.md` — peta cepat tambah 4 modul + refresh tanggal.

**Gaps ditutup** (terkonfirmasi via kode):

- RAG pakai embedding Json + cosine JS (BUKAN pgvector existing bot lain) — Wave 7.
- Handler auto-reply `messages.upsert` sudah terpasang (Wave 1).
- Migrasi `sla_upgrade` + RBAC sudah ada di `prisma/migrations/` (status PENDING di
  entri lama usang).

**Tidak ada perubahan kode** — murni dokumentasi map.

**Catatan**: seluruh kerja Wave 1-8 masih **uncommitted** (git log berhenti di chat
logging `d35f685`). Di luar scope map, tapi risiko kehilangan kerja.

---

## 2026-06-18 — Feature: salam harian terpisah + bot selalu menjawab

**Trigger**: User uji `berapa harga cctv` → dibalas AI (rantai terbukti utuh).
Lalu minta perubahan perilaku salam: salam = pesan TERPISAH, time-based
(pagi/siang/sore/malam WIB), sekali/hari pada kontak pertama; dan bot harus
SELALU menjawab — berapa kali pun disapa (hapus pembungkaman sapaan berulang).

**Keputusan (AskUserQuestion)**: salam dikirim pada **kontak pertama hari itu apa
pun pesannya**; batas WIB **pagi <11, siang 11-14, sore 15-18, malam ≥19**.

**Perubahan kode**:

- `ai/greeting.ts` +`timeGreeting(now?)` (salam WIB via Intl).
- `ai/auto-reply.ts`: kontrak `generateAutoReply` `string|null` → **`string[]`**
  (daftar pesan berurutan; [] = diam). Salam harian di-push sbg pesan terpisah
  (lepas dari intent), lalu balasan AI. Blok "bungkam sapaan telanjang berulang"
  DIHAPUS. closedMessage/needsHuman ikut kontrak array.
- `baileys/bot-manager.ts` `maybeAutoReply`: kirim tiap bubble berurutan (loop).

**File `map/` diupdate**: `modules/ai-reply.md` (Interface, Alur Gate #9-11,
Gotchas).

**Verifikasi**: `tsc --noEmit` bersih. Reset `lastGreetedAt=NULL` di conversation
test agar salam muncul saat demo. **Runtime end-to-end belum diuji** (butuh user
kirim pesan baru; dev-server auto-rebuild+restart saat file disimpan).

---

## 2026-06-18 — Debug: AI tak balas (BotAiConfig.enabled=false, bukan bug)

**Trigger**: User lapor bot tidak auto-reply, "log tidak ada error".

**Root cause (terkonfirmasi via DB)**: query `wabot-pg` (port 5433) →
`BotAiConfig.enabled=f` untuk bot andra, meski toggle modal tampak ON. Pipeline
berhenti di gate `if (!config.enabled) return null` ([auto-reply.ts:62]) → return
null tanpa throw → tak ada error log. Semua pesan (termasuk "iyaa" GENERAL, bukan
hanya "hai") didiamkan, jadi BUKAN greeting-gate.

**Insight diagnostik**: "tidak balas + log bersih" = gate hulu, BUKAN provider/env.
Toggle modal = state form; baru persist setelah klik Simpan (PATCH upsert benar,
bukan bug backend). Beda dari kasus 405/model-invalid yang ADA error log.

**File `map/` diupdate**: `modules/ai-reply.md` (Gotchas dipertajam: cek
`enabled` DB sbg tersangka #1 + query verifikasi).

**Tidak ada perubahan kode** — usage issue (belum di-Simpan).

---

## 2026-06-18 — Dokumentasi modul AI reply (orchestrator auto-reply)

**Trigger**: User minta map sedikit, terutama tentang AI reply.

**Yang dipelajari**: Pipeline auto-reply (`ai/auto-reply.ts`) selama ini tak punya
module sendiri — `ai-layer0.md` cuma cover choke point provider (L0). Padahal
_kebijakan_ balasan (gate berurutan, klasifikasi, memory, handoff) ada di L1.
Hal non-obvious yang dicatat: urutan gate murah→mahal, `needsHuman` set
`takenOver=true` PERSISTEN (bukan jeda), anti-loop berlapis (orchestrator +
bot-manager `notify`+rate-limit), history belum di-fence (gap L4).

**File `map/` diupdate**:

- `modules/ai-reply.md` — **baru**, dokumentasi orchestrator L1.
- `INDEX.md` — peta cepat: pisah baris ai-layer0 (L0) vs ai-reply (L1).

**Pertanyaan yang muncul**:

- [ ] Akurasi `classifyHybrid` saat `AI_CLASSIFY_ENABLED` belum diuji nyata.
- [ ] Fencing history menyeluruh (hardening L4) belum ada.

---

## 2026-06-18 — Fix: burst SLA tak tertutup saat balasan keluar

**Trigger**: User lapor percakapan sudah dibalas tapi tetap muncul di "Belum Dibalas".

**Root cause**: `bot-manager.ts` hanya memanggil `trackMessage` saat
`type === "notify"`. Echo pesan **terkirim** (balasan manual) datang via
`messages.upsert` dengan `type === "append"`, bukan "notify" → cabang OUTBOUND
`trackMessage` tak jalan → burst tak ditutup di Map. Poll 30s memunculkannya lagi
(penghapusan optimistik client di-undo).

**Fix**:

- `bot-manager.ts`: panggil `trackMessage` untuk **OUTBOUND apa pun type-nya**
  (`direction === "OUTBOUND" || type === "notify"`); INBOUND tetap hanya "notify".
- `tracker.ts`: guard — outbound dengan `timestamp < inboundAt` (echo riwayat
  lama) tidak menutup burst.

**Verifikasi**: typecheck bersih. Wajib restart server.

---

## 2026-06-18 — Fix: SLA tidak melacak (pending Map bukan globalThis)

**Trigger**: User lapor percakapan yang sudah take-over + AI off TIDAK masuk SLA.

**Root cause**: `lib/sla/tracker.ts` menyimpan `pending` Map sebagai variabel
modul biasa. Tapi BotManager/monitor (custom server) & route `/api/sla/pending`
(bundle Next) = **instance modul terpisah** (decisions/003). `trackMessage`
mengisi Map di instance custom-server; route membaca Map kosong di instance Next
→ antrian "Belum Dibalas" selalu kosong meski gate human-handled benar.
Regresi sejak `/api/sla/pending` diubah baca `getPendingSnapshot()` (bukan DB).

**Fix**: `pending` di-back ke `globalThis.slaPending` (1 proses → globalThis
dibagi kedua instance). Konsisten dengan pola singleton BotManager/io/prisma.

**Catatan perilaku** (bukan bug): SLA hanya membentuk entri saat ADA pesan
customer yang menunggu balasan manusia (pesan terakhir INBOUND). Toggle
takeover/AI-off baru berdampak pada pesan masuk BERIKUTNYA, atau setelah restart
(`rehydratePending` scan DB). ResponseMetric (ringkasan `/api/sla`) lewat DB,
jadi tak terdampak bug ini.

**Verifikasi**: typecheck bersih. Wajib restart server agar berlaku.

---

## 2026-06-18 — Fix: auto-reply gagal (OpenWebUI 405 + model invalid)

**Trigger**: User lapor log `auto-reply gagal — OpenWebUI generate gagal (405)`.

**Root cause (terkonfirmasi via curl)**: dua bug konfigurasi `.env`:

1. `OPENWEBUI_BASE_URL="https://gpt.alvamitra.com/api"` → provider menambah
   `/api/chat/completions` → URL ganda `/api/api/...` → **405**. Fix: buang `/api`
   (host saja).
2. `AI_DEFAULT_MODEL="glm-4.7"` → endpoint balas 400 "Model not found". Id valid =
   **`glm-4.7:cloud`** (tes balas sungguhan). Fix: ganti ke `:cloud`.

**Aksi**: edit `.env` (base host saja + model `:cloud`). `.env.example` sudah benar
(host root). Catat gotcha di `modules/ai-layer0.md`.

**Wajib**: restart server (`npm start`/`npm run dev`) — env dibaca saat boot. Jika
ada bot dengan `BotAiConfig.model` lawas di DB, ubah lewat modal Edit (kosongkan =
pakai default).

---

## 2026-06-18 — Reorganisasi IA: Dashboard (SLA live) + Performance hub

**Trigger**: User minta SLA live ada di halaman Dashboard, Bot dipindah ke menu
sendiri, Performance jadi hub analitik dengan sub-halaman (pola source). Plan via
EnterPlanMode + AskUserQuestion (semua sub-halaman; transcript viewer ditunda
sampai layer AI kuat; dashboard fokus tanpa "Sedang Chat").

**Routing**: root `/dashboard` kini = **DashboardLiveClient** (SLA live);
bots dipindah ke **`/dashboard/bots`** (`bots/page.tsx`). Hub
`/dashboard/performance` (layout + `PerfTabs`) → redirect ke `leaderboard`;
sub: `leaderboard`, `agents/[botId]` (drilldown), `reply-report`, `dead-air`,
`transcripts` (placeholder — ditunda, gated layer AI).

**Sidebar** (`sidebar.tsx`): dikelompokkan MONITORING (Dashboard, Performa) /
OPERASI (Bot, Percakapan) / SISTEM (Akun, Pengaturan); key `dashboard` baru,
`bots`→`/dashboard/bots`, ikon + `activeKey` diperbarui.

**Komponen baru**: `charts.tsx` (Stat/Histogram/StackedBar/Sparkline/EmptyState
+fmt), `perf/filters.tsx` (TimeRangeFilter/AgentFilter/BusinessHoursToggle —
**query-param driven**, shareable), `dashboard-live-client.tsx`, `perf/perf-tabs.tsx`,
`perf/{leaderboard,agent,reply-report,dead-air}-client.tsx`. `performance-client.tsx`
lama dihapus (digantikan). `accounts-client` PAGE_OPTS +`dashboard`.

**Endpoint**: reuse semua (`/api/sla*`, `/api/scoring/leaderboard`, `/agents/[botId]`).
Tanpa schema/migrasi.

**Verifikasi**: `next build` sukses (semua route terdaftar). Catatan: `tsc`
standalone bisa error sesaat karena `.next/dev/types` basi (dev server mati) —
`next build` regenerasi types & authoritative. Belum diuji visual di browser.

---

## 2026-06-18 — SLA upgrade ke production-grade (mengikuti pola source)

**Trigger**: User minta pelajari SLA source, analisis, tingkatkan. Keputusan
(AskUserQuestion): **SLA hanya untuk balasan MANUSIA** (bot AI-off ATAU
percakapan di-takeover; balasan AI tidak dihitung); **rekam dua waktu**
(wall-clock + jam-kerja, default tampil jam-kerja); sertakan 3 ekstra.

**Schema** (migrasi `sla_upgrade`): `ResponseMetric` +`businessHoursMs` +`withinBusinessHours`; model `DeadAirIncident` (+enum `DeadAirState`),
`BotPerformanceSnapshot`.

**Tracker** (`lib/sla/tracker.ts` rework): gate human-handled (`getBotMetaMap`
cache aiEnabled+workingHours), fix exclusion scope (GLOBAL+PER_BOT), Pending
diperkaya (name/lastText/emitted flags), catat dua waktu via
`businessHoursBetween`/`isWithinWorkingHoursAt`, `getPendingSnapshot`,
`rehydratePending` (pulih saat restart), `evictStale`.

**Baru**: `lib/sla/monitor.ts` (loop 30s: alert `sla:alert` warning/breach +
jadwal dead-air sweep 15m + snapshot harian), `lib/sla/dead-air.ts`,
`lib/sla/snapshot.ts`, `lib/sla/percentile.ts`. `working-hours.ts` +`isWithinWorkingHoursAt`/`businessHoursBetween` (refactor `partsInZone`).
`realtime.ts`+`emitSlaAlert`, `use-socket.ts`+`onSlaAlert`. `server.ts` boot:
`rehydratePending()` + `startSlaMonitor(emitter)`.

**Endpoints**: `/api/sla` (+p50/p95/distribution/?businessHours), `/api/sla/pending`
(baca tracker, no N+1), `/api/sla/reply-report` (+p95), baru
`/api/sla/dead-air`(+`/sweep`), `/api/sla/snapshot`(+`/run`) — sweep/run pakai
admin atau `X-API-Key`.

**Dashboard** (`performance-client.tsx`): toggle "Hanya jam kerja", tile
p50/p95, histogram distribusi (div, Tailwind-safe), badge dead-air, alert
realtime `onSlaAlert`.

**Verifikasi**: `tsc` + `next build` sukses. **Migrasi applied** (Docker hidup).
Belum diuji runtime end-to-end (butuh bot tersambung + pesan nyata).

**Catatan**: hentikan proses `npm run dev` lama (PID lock query engine) untuk
regenerate — sudah dihentikan; user perlu `npm run dev` ulang.

---

## 2026-06-18 — Redesign UI: dark mode + sidebar + design system

**Trigger**: User minta tampilan modern, profesional, minimalis, clean, futuristik
tipis. Keputusan via AskUserQuestion: **dark mode penuh · aksen hijau WhatsApp
modern · sidebar kiri**.

**Design system** (`src/app/globals.css`): token warna Tailwind v4 `@theme`
(`bg-surface/text-muted/border-line/bg-brand`, brand `#25d97e`) + class reusable
`@layer components` (`.card .input .btn-primary .btn-ghost .btn-danger .label
.section-title`). Body dark + radial glow tipis + scrollbar gelap. Bug `font-family:
Arial` lama dibuang (kini Geist).

**Struktur nav**: top-nav (`dashboard-nav.tsx`) **diganti** sidebar kiri. Baru:
`src/app/dashboard/layout.tsx` (server, fetch session sekali) + `src/components/
sidebar.tsx` (`DashboardShell`: sidebar + drawer mobile + topbar + `children`,
active via `usePathname`). Semua client **berhenti** render nav sendiri & wrapper
`min-h-screen` luar; prop `isAdmin/allowedPages` dilepas dari client (kecuali
guard server `requirePageAccess` tetap). `dashboard-nav.tsx` dihapus.

**Restyle ke dark**: login, dashboard-client + bot-card + status-badge + qr-modal +
bot-settings-modal, chat-client (+ bubble; `h-screen`→`h-full`), performance-client,
accounts-client (+ edit modal), settings-client, profile-client.

**Verifikasi**: `tsc --noEmit` + `next build` sukses. Tidak ada perubahan
logika/handler/endpoint — murni presentasi + pemindahan nav ke layout.

**Belum diuji runtime**: tampilan visual aktual di browser (build-only). Floating
bulatan "N" di screenshot lama = indikator dev Next/SDK, bukan kode app.

---

## 2026-06-17 — Gap-closing pasca-crosscheck (investigasi paralel → integrasi)

**Trigger**: User minta terapkan semua gap; 4 agen desain paralel (read-only)
menghasilkan spec per domain, lalu diintegrasikan terpusat (1 migrasi) agar
tidak bentrok.

**Keputusan**: blacklist-only (buang whitelist); clear-memory non-destruktif
(`memoryResetAt`); `allowedPages` kosong = semua (fail-open); export CSV (tanpa
dep); SLA reply-report ringkas; `CRON_API_KEY` untuk cron eksternal.

**WhatsApp engine**: kirim media dari dashboard (`sendMedia` + route + tombol 📎),
grace period 4s pasca-QR, mark-read + `unreadCount` (badge), edit/revoke pesan,
kompresi gambar (sharp), resolusi nama grup otomatis, `reconnectFresh` (regen QR).

**AI**: hybrid classifier (rule+AI, gated `AI_CLASSIFY_ENABLED`) + audit
`MessageClassification`; greeting gate harian; `memoryResetAt` di buildHistory.

**API**: `/auth/me`, `/profile`(+password), `/health`, api-key cron, blacklist
refactor, conversation search/read/memory/delete/export/send-media, message
edit/revoke, bot regenerate-qr/connection-status, SLA config/exclusions/
reply-report/pending, scoring leaderboard/agents/backfill. RBAC helper
`botIdFilterFor/canAccessPage/requirePageAccess` + enforce di halaman.

**Frontend**: halaman Profil; nav guard per-halaman + link Profil; chat search +
unread badge + mark-read + kirim media + responsif mobile + status edit/revoke;
live "Belum Dibalas" di Performa; modal edit izin user di Akun.

**Verifikasi**: `tsc` + `next build` sukses. Dependency baru: `sharp`.

**⚠️ Migrasi DB akumulatif PENDING** (Docker mati): blacklist (drop listType),
SlaConfig, SlaExclusion, MessageClassification, WhatsAppContact, +kolom
Conversation (unreadCount/lastGreetedAt/memoryResetAt) & Message (editedAt/revoked).

**Belum dikerjakan (spec siap)**: vision/multimodal, prompt-template versioning,
dead-air detection, contact-sync display-name penuh, profile-picture cache,
charts/histogram di Performa.

---

## 2026-06-17 — Wave 3-8: Layered AI stack + RBAC + analytics + RAG + UI

**Trigger**: User minta lanjutkan semua wave.

- **Wave 3** (L1 penuh): `AiService.generateStructured` (JSON output toleran
  code-fence), deteksi human-handoff rule-based → auto set `takenOver` + pesan
  estafet.
- **Wave 4** (RBAC + access control): `UserRole`, izin granular
  (`allBotsAccess/allowedBots/allowedPages`), `getSessionUser/getAdminUser/botFilterFor`,
  login tolak nonaktif + `lastLoginAt`. Model `AccessControl` + `lib/ai/access-control.ts`
  (blacklist/whitelist, whitelist-mode) terintegrasi ke auto-reply. API `users`,
  `access-control`. Seed admin → role ADMIN.
- **Wave 5** (SLA): model `ResponseMetric`, `lib/sla/tracker.ts` (burst in-memory,
  inbound→reply), endpoint `GET /api/sla`.
- **Wave 6** (scoring): model `TranscriptScore`, `lib/scoring/scorer.ts` (5 KPI
  via structured output), `POST /api/scoring` + `POST /api/scoring/cron` (untuk
  scheduler eksternal — TIDAK menyentuh bundle server).
- **Wave 7** (RAG L2): **embedding Json + cosine di JS** (BUKAN pgvector — lebih
  compact di skala ini; pgvector existing milik bot lain). `provider.embed`,
  `AiService.embed`, model `KnowledgeChunk`, `lib/ai/rag.ts` (chunk/ingest/retrieve),
  inject ke system prompt (gated `AI_RAG_ENABLED`). API `knowledge`.
- **Wave 8** (frontend): `DashboardNav` (shared, admin-aware), halaman
  `performance` (SLA + leaderboard), `accounts` (CRUD user RBAC), `settings`
  (access control + knowledge base). Polish kartu bot + BotSettingsModal.

**Verifikasi**: `tsc --noEmit` + `next build` sukses tiap wave.

**⚠️ Belum terverifikasi runtime** (butuh infra): RAG (perlu model embedding +
`AI_RAG_ENABLED`), kualitas scoring, alur WA end-to-end. **Migrasi DB akumulatif
PENDING** — Docker mati saat implementasi.

---

## 2026-06-17 — Wave 1-2: Auto-reply AI + kontrol operasional

**Trigger**: Permintaan user — terapkan fitur migrasi dari `chatbot`. Scope
dipersempit (AskUserQuestion): standalone (tanpa AlvaMitra/SmartJMP), arsitektur
Layered AI Stack (gambar dev), provider OpenWebUI + multi-provider.

**Wave 1 — otak bot (sambung `AiService` → `messages.upsert`)**:

- `ai/intent.ts` (L1 rule-based → temperature), `ai/memory.ts` (history dari
  tabel `Message`, tanpa store terpisah), `ai/auto-reply.ts` (orchestrator).
- `ai-service.generateReply` jadi multi-provider fallback chain
  (`AI_FALLBACK_PROVIDERS`). Auto-reply hanya untuk `type==="notify"` (anti
  balas history), hanya INBOUND (anti loop). L4 fencing/scrub aktif di jalur ini.

**Wave 2 — kontrol operasional**:

- Schema: `Bot.groupMentionEnabled`, `Bot.workingHours` (Json), `Conversation.takenOver`.
- `ai/working-hours.ts` (timezone-aware via Intl, default Asia/Jakarta),
  `ai/rate-limit.ts` (anti-spam in-memory per botId:jid).
- Grup: balas saat di-@mention (quoted), gated `groupMentionEnabled`.
- API: `PATCH /api/bots/[id]` (settings + AI config), `PUT /api/conversations/[id]/takeover`.
- UI: `BotSettingsModal` (toggle AI, prompt, temperature, grup, jam kerja),
  badge "AI aktif" di kartu bot, tombol takeover di chat.

**Verifikasi**: `tsc --noEmit` + `next build` sukses.

**⚠️ Migrasi DB PENDING**: schema berubah tapi Docker dev mati saat
implementasi. Wajib `npm run db:migrate` sebelum run (kolom baru belum ada di DB).

---

## 2026-06-17 — Chat logging (catat percakapan customer/bot/grup)

**Trigger**: Permintaan user — halaman chat untuk mencatat semua percakapan,
bisa balas manual, download media, dan sync riwayat lama jika memungkinkan.

**Yang dibangun**:

- Model `Conversation` + `Message` (+ enums) — migrasi `add_chat_logging`
  (dibuat via `prisma migrate diff` karena migrate dev interaktif).
- `message-store.ts` (`persistMessage`, idempotent, dipakai live & history).
- `media.ts` (simpan file ke `MEDIA_DIR`, Docker volume).
- BotManager: `syncFullHistory:true`, handler `messages.upsert` &
  `messaging-history.set`, method `sendText`.
- API: `/api/conversations`, `/[id]/messages`, `/[id]/send`, `/api/media/[id]`.
- UI: `/dashboard/chat` (daftar percakapan + thread + composer) realtime.
- Realtime events `conversation:upsert` & `message:new`.

**Keputusan**: media diunduh hanya untuk pesan LIVE; history sync metadata saja
(hemat storage Synology). History sync best-effort. Lihat `decisions/005`.

**File `map/` dibuat/diupdate**: `modules/chat-logging.md`,
`decisions/005-history-sync-dan-media.md`, `architecture/data-flow.md` (+bagian 5),
`INDEX.md`.

**Terverifikasi**: typecheck + build OK; runtime di DB throwaway (API conversations/
messages/send + halaman /dashboard/chat 200). Bot live tidak diganggu.

**Pertanyaan**: reliabilitas history sync produksi; download media history on-demand;
ambil subject grup untuk nama percakapan.

---

## 2026-06-17 — Login pakai username (bukan email)

**Trigger**: Permintaan user — login cukup username + password.

**Yang diubah**:

- `User.email` → `User.username` (migrasi `rename_email_to_username`, RENAME COLUMN
  non-destruktif + rename unique index).
- Login route (zod + lookup), UI login (field username), seed (`ADMIN_USERNAME`,
  default "admin"), `.env`/`.env.example`, `docker-compose.yml`.
- `AUTH_SECRET` di-generate random (base64url 48 byte).
- Admin baru: username `admin`. Terverifikasi: login OK + WhatsApp tersambung.

**File `map/` diupdate**: `modules/auth-session.md`, `modules/api-routes.md`,
`architecture/stack.md`.

**Catatan**: `prisma migrate dev`/`reset` butuh interaktif/konsen di lingkungan ini
→ pakai migrasi manual (RENAME) + `migrate deploy`.

---

## 2026-06-17 — Inisialisasi project + fondasi MVP + map

**Trigger**: Build awal project WA Bot Manager dari nol (greenfield) + permintaan
dokumentasi `map/` menyeluruh.

**Yang dipelajari / dibangun**:

- Stack terkunci: Next.js 16 fullstack + custom server + Baileys v7 + Socket.IO +
  PostgreSQL/Prisma 6 + OpenWebUI (Layer 0 AI).
- **Baileys v7 wajib** (v6 gagal QR & tak bisa nomor dari LID — feedback user).
  v7 ESM-only `whatsapp-rust-bridge` gagal di `tsx` → runner diganti **esbuild
  bundle + node**. Lihat `decisions/001`.
- Session Baileys disimpan di DB (`usePostgresAuthState`), generik ikut
  `SignalDataTypeMap` (v7-ready).
- Singleton (BotManager/io/aiService/prisma) lewat `globalThis` — jembatan custom
  server ↔ Next API routes. Lihat `decisions/003`.
- MVP terverifikasi runtime: login/CRUD/proteksi + **QR realtime** (create bot →
  CONNECTING → QR → `bot:qr` 7KB) via socket client nyata.

**File `map/` yang dibuat**:

- `INDEX.md`, `architecture/{overview,stack,data-flow}.md`
- `modules/{ai-layer0,baileys-engine,realtime,auth-session,api-routes,dashboard-ui}.md`
- `decisions/{001-baileys-v7-esbuild-runner,002-prisma-6,003-singleton-globalthis,004-custom-server-socketio}.md`

**Catatan koreksi**: keputusan awal sempat memilih Baileys v6 demi "stabilitas";
dikoreksi oleh feedback user menjadi v7 + runner esbuild.

**Pertanyaan yang muncul**:

- [ ] Auto-reply AI: pasang handler `messages.upsert` → `AiService.generateReply`.
- [ ] L2 RAG (pgvector) — ada container `alvabot_postgres` (pgvector) yang bisa di-reuse?
- [ ] Batching `creds.update` bila jumlah bot bertambah.

---
