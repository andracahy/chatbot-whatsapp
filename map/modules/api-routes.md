# Modul: API Routes

> **Tanggung jawab**: Endpoint HTTP untuk auth & CRUD bot.
> **Last updated**: 2026-06-17

## Lokasi
- `src/app/api/auth/login` `POST` — login, set cookie
- `src/app/api/auth/logout` `POST` — hapus cookie
- `src/app/api/bots` `GET` (list) / `POST` (create)
- `src/app/api/bots/[id]` `DELETE` (hapus bot)
- `src/app/api/bots/[id]/reconnect` `POST` (minta QR / reconnect)
- `src/app/api/bots/[id]/logout` `POST` (logout WA, simpan bot)

## Kontrak penting
| Endpoint | Body | Sukses | Auth |
|---|---|---|---|
| login | `{username,password}` (zod) | 200 + cookie | publik |
| bots POST | `{name, role}` (zod, role enum) | 201 `{bot}` + trigger `connect()` | cookie |
| bots GET | — | 200 `{bots: [...aiConfig]}` | cookie |
| bots/[id] DELETE | — | 200; `deleteBot` (cascade) | cookie |

## Logika Inti (MENGAPA)
- **POST bots** membuat row (status CONNECTING) lalu `getBotManager().connect()`
  TANPA await selesai — QR menyusul via Socket.IO, bukan via response HTTP.
- Validasi input pakai **zod** di boundary (login & create bot).
- Semua route bot cek `getSessionUserId()` di awal (proxy tak jaga `/api`).

## Area Berisiko
- `getBotManager()` melempar jika dipanggil di luar konteks custom server. Aman
  karena API routes jalan di proses yang sama dengan `server.ts` (instance dari
  globalThis). Lihat `decisions/003`.

## Gotchas
- `params` adalah `Promise<{id}>` (Next 16) → wajib `await params`.
- Enum role di-hardcode di zod (`SALES|SUPPORT|ADMIN|SALES_INTERNAL`) — sinkron
  dengan `prisma/schema.prisma` `BotRole`.
