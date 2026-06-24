# Modul: Scheduler (background jobs)

> **Tanggung jawab**: Menjalankan pekerjaan berkala in-process (scoring batch +
> deteksi insight) tanpa memerlukan cron eksternal.
> **Last updated**: 2026-06-24

## Lokasi
- Source: `src/lib/scheduler.ts`
- Diinisialisasi di: `server.ts` saat boot (`startBackgroundJobs()`)
- Endpoint pemicu manual: `/api/scoring/cron`, `/api/insights/run`

## Interface Publik
| Export | Tipe | Dipakai oleh |
|---|---|---|
| `startBackgroundJobs()` | fn → void | `server.ts` (sekali saat boot) |

## Konfigurasi (env)
| Var | Default | Keterangan |
|---|---|---|
| `SCORING_EVERY_MS` | `21600000` (6 jam) | interval antar-run |
| `SCORING_BATCH_LIMIT` | `100` | maks percakapan per-run scoring |
| `SCORING_MAX_ATTEMPTS` | `5` | cap retry FAILED sebelum berhenti diretry scheduler |

## Logika Inti (MENGAPA)
- **Idempoten via `globalThis.bgJobs`**: `startBackgroundJobs()` bisa dipanggil
  berkali-kali (mis. hot-reload dev) tanpa membuat timer ganda. Cek `g.bgJobs`
  sebelum `setInterval`.
- **Warm-up 30 detik**: run pertama ditunda `setTimeout(..., 30_000)` agar DB
  dan bot sudah siap saat server baru nyala.
- **`.unref()`**: timer tidak menahan proses Node hidup jika event loop sudah
  kosong — aman untuk graceful shutdown.
- **Endpoint dual-auth tetap ada**: `/api/scoring/cron` dan `/api/insights/run`
  memungkinkan pemicu dari cron eksternal (Synology Task Scheduler) atau
  debugging manual, tanpa bergantung pada timer in-process.

## Jobs yang dijalankan per siklus
1. `backfillUnscored(30, BACKFILL_LIMIT)` — scoring percakapan yang belum dinilai.
2. `runInsightDetection()` — deteksi pola anomali dari percakapan terbaru.
3. `logAiAction(...)` — catat eksekusi batch ke tabel audit.

## Dependensi
- `src/lib/scoring/scorer.ts` — `backfillUnscored`
- `src/lib/insights/detector.ts` — `runInsightDetection`
- `src/lib/ai/tools.ts` — `logAiAction`

## Dipakai oleh
- `server.ts` — dipanggil satu kali setelah server HTTP dan Socket.IO siap.

## Robustness scheduler (3 gap ditutup 2026-06-24)
Audit menemukan 3 gap di lapisan scheduler (inti scoring sendiri robust). Semua DIPERBAIKI:
- **Conv terlalu pendek (clog)**: dulu `turns<2` → `return null` tanpa baris → selalu lolos filter
  backfill → dicoba ulang tiap siklus, memakan slot 100/run (ping 1-baris banyak di WA). **Fix**:
  tulis baris terminal `status=SKIPPED` (`scorer.ts`); `backfillUnscored` mengecualikan SKIPPED.
  Trade-off: bila conv SKIPPED kelak bertumbuh, scheduler TAK menyentuhnya lagi — evaluasi ulang
  via manual "Nilai semua" (`scoreRecent` tak memfilter status).
- **`FAILED` retry tanpa batas**: dulu filter `status not SCORED` → FAILED diretry selamanya. **Fix**:
  kolom `attempts` (increment tiap FAILED di catch); backfill hanya ambil `FAILED && attempts < cap`
  (`SCORING_MAX_ATTEMPTS`, default 5). Transient tetap sembuh; permanen berhenti. Manual bypass cap.
- **Tak ada re-entrancy guard**: dulu `setInterval` menembak tanpa cek run sebelumnya. **Fix**: flag
  `globalThis.bgRunning` (skip siklus bila run sebelumnya masih jalan) — `scheduler.ts`.
- Migrasi: `20260624040000_score_robustness` (enum `SKIPPED` + kolom `attempts Int @default(0)`).
