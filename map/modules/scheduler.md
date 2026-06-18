# Modul: Scheduler (background jobs)

> **Tanggung jawab**: Menjalankan pekerjaan berkala in-process (scoring batch +
> deteksi insight) tanpa memerlukan cron eksternal.
> **Last updated**: 2026-06-18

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
