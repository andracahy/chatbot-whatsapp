# Modul: Dashboard UI

> **Tanggung jawab**: Halaman login & dashboard kelola bot + QR realtime.
> **Last updated**: 2026-06-17

## Lokasi
- `src/app/login/page.tsx` — form login (client)
- `src/app/dashboard/page.tsx` — server component, fetch awal bots
- `src/components/dashboard-client.tsx` — orchestrator (client)
- `src/components/bot-card.tsx`, `qr-modal.tsx`, `status-badge.tsx`
- `src/hooks/use-socket.ts` — koneksi Socket.IO
- `src/lib/types.ts` — `BotView`, `ROLE_LABELS`, `STATUS_LABELS`

## Logika Inti (MENGAPA)
- **`dashboard/page.tsx` server-side** ambil daftar bot awal (`force-dynamic`,
  status berubah realtime → no cache), lalu serahkan ke client component.
- **`dashboard-client.tsx`** pegang state bots + map qrDataUrl; `useSocket`
  meng-update status & QR. Saat create bot → buka modal QR → menunggu event
  `bot:qr` → saat `bot:status=CONNECTED` modal tampil sukses.
- **`BotView` DTO** (subset aman) dikirim ke client — tanpa creds/keys.
- QR di-render dari data URL (`qr-modal`), pakai `next/image` `unoptimized`.

## Dependensi
| Dari | Yang dipakai |
|---|---|
| `src/hooks/use-socket` | event bot:qr / bot:status |
| API `/api/bots*` | create/list/delete/reconnect |

## Area Berisiko
- State bot di client bisa drift dari DB kalau event socket terlewat (mis. koneksi
  socket putus). Refresh halaman = re-fetch dari server (sumber kebenaran).

## Gotchas
- `ROLE_LABELS`/`STATUS_LABELS` harus sinkron dengan enum Prisma.
- Komponen yang pakai hook/handler = `"use client"`. `page.tsx` dashboard tetap
  server component (hanya fetch + render client).
