# 004 — Custom server untuk Next + Socket.IO + BotManager

> **Status**: Accepted
> **Tanggal**: 2026-06-17

## Konteks
QR & status bot harus sampai ke browser realtime. Next.js App Router tidak bisa
meng-host WebSocket server di route handler. Baileys juga perlu proses long-lived
yang memegang koneksi.

## Keputusan
`server.ts` membungkus dalam satu proses: Next (`app.getRequestHandler()`) +
Socket.IO (di server HTTP yang sama) + BotManager (`initBotManager` + `start()`).
Entry point = bundle server, BUKAN `next start`.

## Alasan
- Socket.IO butuh akses server HTTP mentah.
- BotManager perlu hidup selama proses → cocok di server boot, sekalian reconnect
  bot aktif.
- Single-process sederhana untuk target 1-20 bot.

## Konsekuensi
**Positif:** realtime + engine + UI satu deploy; mudah di Synology (1 container).
**Negatif / Trade-off:**
- Tidak bisa pakai hosting yang mengasumsikan `next start` (mis. Vercel serverless).
  → memang ditujukan untuk Synology/VPS/Cloudways (container).
- Skala horizontal perlu sticky session + adapter Socket.IO (nanti).

## Alternatif yang Ditolak
| Opsi | Alasan ditolak |
|---|---|
| Next standalone + service Baileys terpisah | 2 service, perlu IPC; over-engineering MVP |
| Polling QR via HTTP | UX lebih buruk, tidak instan |
