# Modul: Insights (Layer 5 — Proaktif/Prediktif)

> **Tanggung jawab**: deteksi temuan/anomali otomatis lalu munculkan tanpa diminta.
> **Last updated**: 2026-06-18

## Inti
- **Keputusan DETERMINISTIK, AI hanya menarasikan** (prinsip "never decides outcomes").
- `src/lib/insights/detector.ts` `runInsightDetection()`:
  - **score_drop**: rata-rata composite 7 hari vs 8–30 hari, turun ≥0.8 (min sampel base≥5, recent≥3).
  - **compliance_drop**: kepatuhan SLA (dari `BotPerformanceSnapshot`) 7 hari vs 8–30 hari, turun ≥15 poin.
  - **dedup**: lewati bila sudah ada `Insight` OPEN (bot+kind) dalam 24 jam.
  - **narasi**: 1 kalimat via `getAiService().generateStructured` (opsional; bila AI nonaktif → null, detail deterministik tetap tampil).
- Disimpan ke model `Insight` (severity INFO/WARN/CRIT, state OPEN/ACK, value/baseline).

## Pemicu & tampilan
- Otomatis: `monitor.ts` jalankan sekali per hari (setelah `buildDailySnapshots`).
- Manual: `POST /api/insights/run` (dual-auth admin/X-API-Key).
- Tampil: banner di `dashboard-live-client` (`GET /api/insights?state=OPEN`, RBAC botFilter); admin "Tandai dibaca" → `PATCH /api/insights/[id]` (ACK).

## L3 audit terkait
- `src/lib/ai/tools.ts`: registry tool berizin + `logAiAction()` → model `AiActionLog`
  (audit siapa/sumber memicu aksi AI: score / score.batch / insights.run).

## Catatan
- Butuh migrasi (`AiActionLog`, `Insight`). Bila `BotPerformanceSnapshot` kosong, compliance_drop tak jalan sampai snapshot terisi.
- Belum ada: forecast/ETA breach, root-cause — ruang pengembangan berikutnya.
