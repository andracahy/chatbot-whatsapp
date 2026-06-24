# ADR 012 — Pemicu skor bulk = backfill (bukan re-score), satu jalur ber-guard

> **Status**: DIEKSEKUSI · **Tanggal**: 2026-06-24
> **Mengganti**: keputusan implisit lama "tombol manual = re-score percakapan terbaru"
> **File**: `lib/scoring/scorer.ts`, `app/api/scoring/backfill/route.ts`,
> `components/perf/funnel-client.tsx`, `components/perf/transcript-score-client.tsx`

## Konteks
Ada 3 pemicu scoring dengan 2 fungsi inti berbeda:
- `scoreRecent(days, limit)` — ambil N percakapan terbaru, **skor ulang semua** (re-score).
- `backfillUnscored(days, limit)` — **hanya isi yang belum SCORED**; lewati terminal
  (SKIPPED & FAILED yang lewat cap retry).

Sebelumnya: tombol bulk **"Hitung sekarang"** (Funnel) & **"Nilai semua"** (Transkrip)
keduanya panggil `scoreRecent` via `/api/scoring/cron`. Masalah:
1. **Niat ≠ implementasi**: tooltip "Nilai semua" berbunyi *"…yang belum dinilai"* (backfill),
   tapi kodenya re-score semua → boros token menilai ulang yang sudah ada.
2. **Funnel rusak**: URL pakai backslash (`"\api\scoring\cron"`) → escape JS → `"apiscoringcron"`
   → 404 senyap (ditelan `.catch`). Tombol tak melakukan apa-apa.
3. **Tanpa guard**: `/api/scoring/cron?async=1` tak cek re-entrancy → klik manual bisa jalan
   barengan schedule (`lib/scheduler.ts`) → double-score + race upsert + dobel biaya AI.

Schedule in-process (`backfillUnscored` + guard `globalThis.bgRunning` + tiap 6 jam) adalah
pola paling robust yang sudah ada.

## Keputusan
**Satukan pemicu bulk ke `backfillUnscored`, ber-guard bersama schedule, async.**

- `scorer.ts`: tambah `runBackfillGuarded()` — bungkus `backfillUnscored` dengan guard
  `globalThis.bgRunning` (KEY SAMA dengan scheduler → mutual-exclusion). Return `-1` bila
  dilewati karena run lain (manual/schedule) sedang jalan.
- `/api/scoring/backfill`: dukung `async=1` (balas cepat, jalan di latar) + pakai
  `runBackfillGuarded` + `logAiAction` (skip log bila dilewati).
- Tombol bulk Funnel & Transkrip → arahkan ke `/api/scoring/backfill?...&async=1`, lalu poll
  refresh (6×5 dtk). Tooltip Funnel diperbaiki ("isi yang belum dinilai").

**Re-score tetap ada, TAPI hanya eksplisit per-percakapan** — tombol "Skor ulang" /
"Nilai dengan AI" (detail transkrip) → `scoreConversation` (koreksi manusia dilindungi).
Tak ada tombol re-score massal; bila kelak perlu (mis. setelah ganti prompt), tambah aksi
admin eksplisit terpisah.

## Konsekuensi
- Tombol manual = "immediacy" (lihat hasil sekarang tanpa nunggu 6 jam), tapi mekaniknya
  seaman schedule (hemat, skip terminal, anti-overlap).
- `scoreRecent` & `/api/scoring/cron` **tetap ada** namun tak lagi dipakai UI (jalur re-score
  recent untuk eksternal/manual bila diperlukan). Tidak dihapus (YAGNI vs. menjaga kapabilitas).
- Bila admin klik bulk saat schedule kebetulan jalan → respons `skipped`/`-1`; poll tetap
  menampilkan hasil schedule. Edge case langka (schedule ~detik tiap 6 jam).

## Alternatif ditolak
- **Hapus tombol manual, andalkan schedule penuh**: kehilangan immediacy untuk demo/laporan.
- **Semua jadi `scoreRecent`**: boros (re-score yang sudah dinilai) + tak skip terminal.
