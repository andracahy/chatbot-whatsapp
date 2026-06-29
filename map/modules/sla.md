# Modul: SLA (response metrics + dead-air + snapshot)

> **Tanggung jawab**: Ukur kecepatan balasan **MANUSIA**, antrian "Belum Dibalas"
> realtime, deteksi percakapan terbengkalai, dan rollup performa harian.
> **Last updated**: 2026-06-26 (koreksi drift: boot fresh-start, bukan rehydrate)

## Lokasi
- Source: `src/lib/sla/` — `tracker.ts` (inti), `monitor.ts` (loop 30s),
  `dead-air.ts`, `snapshot.ts`, `percentile.ts`.
- Boot: `server.ts` → `startSlaMonitor(emitter)`. **TIDAK** memanggil `rehydratePending()`
  (sengaja fresh-start, lihat "Perilaku saat restart" di bawah).
- Hook produksi metrik: `lib/baileys/bot-handler.ts` → `trackMessage()` (pesan)
  & `markRepliedByReaction()` (reaksi emoji CS, event `messages.reaction`).
- Jam kerja: `lib/ai/working-hours.ts` (`isWithinWorkingHoursAt`, `businessHoursBetween`).
- API: semua `/api/sla/*` (lihat `api-routes.md`). Realtime: `realtime.ts` `emitSlaAlert`.

## Interface Publik (`tracker.ts`)
| Export | Tipe | Dipakai oleh |
|---|---|---|
| `trackMessage(conversation, message)` | fn (tak throw) | bot-manager saat pesan live |
| `reconcileAfterRevoke(conversation)` | fn → bool (tak throw) | bot-handler saat pesan ditarik |
| `rehydratePending()` | fn → count | **TIDAK dipakai lagi** (ada di tracker, tak dipanggil; lihat "Perilaku saat restart") |
| `getPendingSnapshot(botIds?)` | fn → `PendingBurst[]` | monitor |
| `getPendingView(botIds?)` | fn → `SlaPendingItem[]` (elapsedMs jam-kerja + `ticking`) | `/api/sla/pending` |
| `markEmitted(convId, tier)` | fn | monitor (idempotensi alert) |
| `evictStale(maxAgeMs)` | fn | monitor tiap tick |
| `getSlaThresholds` / `invalidate*` | fn (cache) | monitor + PATCH config/exclusions |

`buildDailySnapshots(date?)` (snapshot.ts), `sweepDeadAir(opts?)` (dead-air.ts),
`percentile/distribution` (percentile.ts), `startSlaMonitor(emitter)` (monitor.ts).

## Logika Inti (MENGAPA)
- **SLA hanya menghitung balasan MANUSIA**, bukan AI. Sebuah burst dilacak hanya
  bila `conversation.takenOver=true` ATAU `bot.aiConfig.enabled=false`
  (`isHumanHandled()`). Alasan: adil — bot AI boleh "lambat", SLA mengukur throughput
  manusia. Keputusan ini diambil eksplisit (lihat changelog 2026-06-18 SLA upgrade).
- **`pending` Map disimpan di `globalThis.slaPending`**. BotManager (custom server)
  MENGISI burst; route `/api/sla/pending` (bundle Next) MEMBACA-nya — dua instance
  modul berbeda (`decisions/003`). Tanpa globalThis, antrian selalu kosong. Ini
  pernah jadi bug nyata (changelog 2026-06-18).
- **Dua waktu direkam** di `ResponseMetric`: `responseMs` (wall-clock) +
  `businessHoursMs` (hanya milidetik di jam kerja) + `withinBusinessHours`. Laporan
  compliance default pakai businessHoursMs (adil lintas bot beda jam kerja);
  wall-clock untuk audit. `businessHoursBetween` iterasi per-menit (cap aman 60 hari).
- **`businessHoursMs` SUDAH per-bot**: untuk bot dengan `workingHours` null/`enabled=false`,
  `businessHoursBetween` mengembalikan wall-clock penuh → `businessHoursMs === responseMs`.
  Maka "selalu pakai businessHoursMs" otomatis = jam-kerja bila bot mengaktifkan jadwal,
  wall-clock bila tidak. **Toggle global "Hanya jam kerja" dihapus** dari dashboard &
  halaman Performance (changelog 2026-06-18); UI selalu kirim `businessHours=1`. Param
  `businessHours` di `/api/sla` & `/api/sla/reply-report` tetap ada (default true) demi
  kompatibilitas, tapi tak lagi dipakai client.
- **Reaksi emoji CS = balasan**: reaksi dari "me" (CS/operator, bukan pencabutan)
  ke pesan customer menutup burst SLA + catat `ResponseMetric` (replyAt = waktu
  reaksi). Reaksi datang via event `messages.reaction` (BUKAN `messages.upsert`)
  jadi tak lewat `trackMessage` — hook terpisah di bot-handler memanggil
  `markRepliedByReaction(conversationId, reactedAt)`. Gate sama (DIRECT +
  human-handled + bukan blacklist). `recordReply` jadi sumber tunggal logika
  "tutup burst + catat metric" untuk OUTBOUND maupun reaksi. (changelog 2026-06-24.)
- **`trackMessage` routing**: OUTBOUND **apa pun type-nya** menutup burst; INBOUND
  hanya `type==="notify"` (buka burst baru). INBOUND "append" diabaikan agar resync
  riwayat tak bikin SLA palsu. Echo lama dijaga `if (message.timestamp < inboundAt) return`.
  (Ini fix dari bug "burst tak tertutup saat balasan keluar" — changelog 2026-06-18.)
- **Monitor 30s** (`startSlaMonitor`): per burst hitung elapsed business-hours →
  emit `sla:alert` warning/breach (sekali per tier via `emitted*` flag) → `evictStale`
  (>24h) → tiap 15m `sweepDeadAir` → ganti hari WIB `buildDailySnapshots`.
- **Perilaku saat restart (FRESH-START, bukan rehydrate)**: `server.ts` SENGAJA
  **tidak** memanggil `rehydratePending()` saat boot — pending Map mulai KOSONG.
  Alasan: saat app down, balasan agent (mis. dari HP) belum ter-sync dari WhatsApp,
  jadi rehydrate akan menandai chat yang SUDAH dibalas sebagai "menunggu balasan"
  (false pending). Konsekuensi: tab "Belum Dibalas" kosong pasca-restart sampai ada
  pesan masuk BARU; burst lama tak dibangun ulang. `rehydratePending()` masih ada di
  `tracker.ts` tapi tak dipanggil dari mana pun (changelog "SLA auto-reset saat up").
  Riwayat metrik & dead-air tetap dari DB (tak terpengaruh).
- **Dead-air sweep PERTAMA ditunda ~1 menit** pasca-boot (`DEAD_AIR_BOOT_DELAY_MS`,
  default 60_000ms, override via env `SLA_DEAD_AIR_BOOT_DELAY_MS`). `monitor.ts` mundurkan
  `lastDeadAirAt` agar syarat sweep baru terpenuhi setelah boot-delay. Beri jeda bot
  reconnect & sync riwayat agar chat yang dibalas saat down tak ke-flag dead-air palsu.
  Interval rutin tetap 15 mnt. Tick monitor sendiri jalan tiap 30s sejak boot.
- **Cache config 60s** (`getBotMetaMap`, `getExclusions`, `getSlaThresholds`) agar
  tiap tick tak query DB; mutasi via dashboard panggil `invalidate*`.
- **Counter live tanpa divergensi**: `getPendingView` kirim `elapsedMs` jam-kerja
  (rumus SAMA seperti monitor) + `ticking` (bot sedang dalam jam kerja). Client tick
  1s menambah delta wall-clock SEJAK fetch **hanya saat `ticking`** → angka naik mulus,
  beku di luar jam kerja (tak merah palsu seperti dulu saat client pakai wall-clock
  mentah). Tone dihitung client dari elapsed tampil vs thresholds (dikirim di response).
- **Blacklist (`SlaExclusion`) difilter di read-path**: `getPendingView` skip
  `isExcluded(botId, normalizeIdentifier(jid))` — jadi "Abaikan" langsung efektif
  setelah `invalidateSlaExclusions()`+refetch walau burst masih di Map, dan menutup
  celah `rehydratePending` yang tak cek exclusion. UI: dialog Blacklist + tombol
  "Abaikan" per kartu (admin) → `POST /api/sla/exclusions`.
- **"Sedang Chat" (`getActiveView`)**: percakapan DIRECT aktivitas ≤1 jam, BUKAN di
  pending Map, tidak di-blacklist; take 50 → max 24, urut `lastMessageAt` desc.
  Dikirim bareng pending di `/api/sla/pending` (`{ pending, active, thresholds }`).
- **Ambang dinamis (UI)**: dialog stepper menit (1–60) → `PATCH /api/sla/config`
  (admin) → `invalidateSlaThresholds()`. Kontrol admin di header dashboard
  (gating via `GET /api/auth/me` role==ADMIN).
- **Penambahan/penghapusan entri = server otoritatif, socket cuma sinyal invalidasi**:
  `sla:alert` & `message:new` memicu refetch (dikoalesir 1.2s), poll 60s rekonsiliasi.
  Simetris (tak ada optimistic yang flicker saat echo). ⚠️ Untuk item yang masih
  menunggu di bawah ambang warning, TIDAK ada event socket apa pun → angka naik dari
  tick 1s, bukan dari socket. Payload `sla:alert` tanpa PII (broadcast global) → data
  tampil selalu dari endpoint RBAC-filtered.

## Area Berisiko
- `globalThis.slaPending`: setiap perubahan struktur burst harus konsisten di
  penulis (bot-manager) DAN pembaca (route pending). Uji lintas-instance.
- State pending hanya in-memory → hilang saat crash/restart dan **TIDAK dipulihkan**
  (fresh-start by-design, lihat "Perilaku saat restart"). Untuk MVP cukup; produksi
  besar butuh durable queue.
- `businessHoursBetween` per-menit: ratusan burst × tick 30s bisa berat → awasi latensi.
- `markEmitted("breach")` men-set warning juga (breach = sudah lewat warning) — warning
  tak terkirim terpisah bila langsung breach. Ini perilaku yang diharapkan.

## Gotchas
- **Revoke pesan direkonsiliasi** (`reconcileAfterRevoke`, dipanggil dari handler
  `messages.update`): customer tarik pesan → cek pesan masuk non-revoked setelah balasan
  keluar terakhir. Tak ada → burst dibuang (tak lagi "Belum Dibalas"); masih ada → `inboundAt`
  digeser ke pesan masuk tertua yang hidup. Tanpa ini burst menggantung tanpa isi. Dashboard
  ikut refetch via `onMessageUpdate` (revoke = `message:update`, bukan `message:new`/`sla:alert`).
- **Perubahan toggle AI/takeover baru berdampak pada pesan BERIKUTNYA** (atau setelah
  restart via rehydrate). Burst hanya terbentuk saat ada pesan customer menunggu
  balasan manusia (pesan terakhir INBOUND).
- `/api/sla` (ringkasan via ResponseMetric DB) TIDAK terdampak bug instance-bridge;
  hanya `/api/sla/pending` (baca tracker memory) yang sensitif.
- Wajib **restart server** agar perubahan kode tracker/monitor berlaku (loop di-boot sekali).

## Model Prisma terkait
`ResponseMetric` (responseMs/businessHoursMs/withinBusinessHours/breached),
`DeadAirIncident` (unique convId+lastInboundAt, state OPEN/RESOLVED),
`BotPerformanceSnapshot` (unique botId+date), `SlaConfig` (singleton warning/breach),
`SlaExclusion` (GLOBAL/PER_BOT).

## Belum Dipahami / Perlu Investigasi
- [ ] Akurasi `sweepDeadAir` pre-filter wall-clock vs perhitungan business-hours penuh.
- [ ] Durability burst saat crash mendadak (rehydrate hanya cover restart bersih).
- [ ] Socket masih broadcast global tanpa auth. Aman sekarang (payload non-PII +
  data dari endpoint RBAC-filtered), tapi room per-bot + auth socket = optimasi/
  hardening berikutnya bila operator multi-tenant makin banyak.
