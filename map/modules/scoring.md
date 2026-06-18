# Modul: Scoring (penilaian transkrip)

> **Tanggung jawab**: Nilai kualitas percakapan via 5 KPI (LLM structured output),
> simpan ke `TranscriptScore`, sajikan leaderboard & drilldown.
> **Last updated**: 2026-06-18

## Lokasi
- Source: `src/lib/scoring/scorer.ts`
- API: `/api/scoring` (GET list+agregat, POST 1 percakapan), `/scoring/cron`,
  `/scoring/backfill`, `/scoring/leaderboard`, `/scoring/agents/[botId]`.
- UI: `performance/leaderboard` + `performance/agents/[botId]`.

## Interface Publik
| Export | Tipe | Dipakai oleh |
|---|---|---|
| `scoreConversation(convId)` | fn → `ScoreResult \| null` | POST `/scoring`, batch |
| `scoreRecent(maxAgeDays=7, limit=50)` | fn → count | `/scoring/cron` |
| `backfillUnscored(maxAgeDays=30, limit=50)` | fn → count | `/scoring/backfill` |

`ScoreResult = { helpfulness, clarity, politeness, resolution, composite, reasoning?, outcome? }` (KPI 0..5).
`outcome` (hasil percakapan, untuk Funnel) = salah satu `ordered|quoted|declined|referred|fizzled|info_only|awaiting|unknown` — dinormalisasi (default `unknown`), disimpan di kolom JSON `scores.outcome` (tanpa migrasi). Dipakai `/api/scoring/funnel`.

## Logika Inti (MENGAPA)
- **5 KPI, bukan satu skor**: composite dipakai untuk ranking leaderboard, tapi KPI
  individual = diagnostik (bot kuat di clarity tapi lemah di resolution → butuh
  latihan closing). Satu skor saja terlalu kabur.
- **`generateStructured` (structured output), bukan parse manual**: menjamin JSON
  valid & repeatable tanpa regex rapuh. Lihat `ai-layer0.md` (L0 choke point).
- **`scoreRecent` vs `backfillUnscored`**: dua use-case beda — `scoreRecent` = cron
  rutin (percakapan baru diupdate, belum ada skor); `backfill` = sapu historis yang
  belum pernah dinilai. Keduanya idempotent (skip yang sudah ada skor).
- **Clamp 0..5 + recompute composite** bila model nakal kembalikan di luar rentang
  atau lupa composite (defensive — jangan biarkan leaderboard pecah).
- **Batas**: `messages.length < 2` → tak dinilai; ambil maks ~60 pesan terakhir
  (hemat token, fokus konteks panas).

## Area Berisiko
- Scoring **bukan real-time**: skor baru muncul setelah cron/backfill atau POST
  manual. Leaderboard bisa "tertinggal" dari aktivitas terbaru.
- AI down → `scoreConversation` return `null` (fail-safe, tidak throw) → percakapan
  tetap unscored, akan ter-backfill nanti.

## Gotchas
- `cron`/`backfill` dual-auth (admin ATAU `X-API-Key`) — dijalankan scheduler di luar
  proses server (tak menyentuh bundle Baileys). Lihat `api-routes.md`.
- Composite di-aggregate di memory dari skor mentah (tidak ada kolom composite global pre-store).

## Belum Dipahami / Perlu Investigasi
- [ ] Kualitas/konsistensi skor LLM belum diuji nyata pada transkrip produksi.
