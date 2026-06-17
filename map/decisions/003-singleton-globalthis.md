# 003 — Singleton lewat globalThis

> **Status**: Accepted
> **Tanggal**: 2026-06-17

## Konteks
Custom server (`server.ts`, di-bundle esbuild) dan Next API routes (di-bundle
Turbopack) adalah **konteks modul terpisah**. `import` modul yang sama bisa
menghasilkan instance objek berbeda. BotManager yang memegang koneksi Baileys
HARUS sama persis dengan yang dipanggil API route, kalau tidak socket tak
ditemukan.

## Keputusan
Simpan semua singleton di **`globalThis`**: `botManager`, `io`, `aiService`,
`prisma`. `server.ts` saat boot membuat & mengisi (`initBotManager`, `setIo`).
API route hanya membaca (`getBotManager`, `getIo`, `getAiService`).

## Alasan
Pola standar (sama seperti Prisma client singleton di dev). Tidak butuh IPC/broker
untuk single-process. `getBotManager()` melempar bila belum diinisialisasi →
ketahuan dini kalau dijalankan di luar custom server.

## Konsekuensi
**Positif:** state konsisten lintas konteks; tanpa infra tambahan.
**Negatif / Trade-off:**
- Hanya valid untuk **single-process**. Kalau scale ke multi-instance (>20 bot,
  worker terpisah), perlu pindah ke broker (Redis/queue) — bukan lagi globalThis.
- `prisma` hanya disimpan di globalThis saat dev; di production tiap konteks bisa
  punya client sendiri (acceptable; bukan masalah korrektness).

## Alternatif yang Ditolak
| Opsi | Alasan ditolak |
|---|---|
| Import biasa | dua instance modul → BotManager terpisah dari pemegang socket |
| Redis/broker sejak awal | over-engineering untuk 1-20 bot single-process |
