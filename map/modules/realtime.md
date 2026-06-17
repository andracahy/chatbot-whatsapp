# Modul: Realtime (Socket.IO)

> **Tanggung jawab**: Push QR & status bot ke browser secara realtime.
> **Last updated**: 2026-06-17

## Lokasi
- Server: `src/lib/realtime.ts` (emitter + holder io di globalThis)
- Wiring: `server.ts` (buat `io`, `setIo`, `createSocketEmitter`)
- Client: `src/hooks/use-socket.ts`

## Interface Publik
| Export | Tipe | Digunakan oleh |
|---|---|---|
| `RealtimeEmitter` | interface (`emitQr`, `emitStatus`) | BotManager |
| `createSocketEmitter(io)` | fn → emitter | `server.ts` |
| `setIo/getIo` | fn | server boot / akses io |
| `useSocket({onQr,onStatus})` | hook | dashboard client |

## Event
| Event | Payload | Arah |
|---|---|---|
| `bot:qr` | `{botId, qrDataUrl}` | server → client |
| `bot:status` | `{botId, status}` | server → client |

## Logika Inti (MENGAPA)
- **Broadcast global** (`io.emit`), payload memuat `botId`; client filter sesuai
  halaman. MVP single-admin + ≤20 bot → tidak perlu manajemen room. Kalau nanti
  multi-user, ganti ke room per-user/bot.
- **Emitter abstraction**: BotManager bergantung ke `RealtimeEmitter`, bukan
  Socket.IO langsung → engine bisa diuji/diganti transport tanpa ubah BotManager.
- **Path default** `/socket.io`; client `io()` connect same-origin.

## Area Berisiko
- `getIo()` undefined kalau diakses sebelum `server.ts` boot (mis. dari konteks
  non-server). BotManager menerima emitter saat `initBotManager`, jadi aman.

## Gotchas
- Karena custom server, Socket.IO menempel di server HTTP yang sama dengan Next.
  Tidak akan jalan di `next start` biasa.
