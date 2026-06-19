# Modul: RBAC (Manajemen User Multi-peran)

> **Tanggung jawab**: Otentikasi sesi + otorisasi per-user (admin/operator)
> dengan filter bot & halaman yang fleksibel.
> **Last updated**: 2026-06-18

## Lokasi
- Core: `src/lib/session.ts` — guard sesi + filter RBAC
- Auth: `src/lib/auth.ts` — JWT HS256 + bcrypt
- API: `src/app/api/users/route.ts`, `src/app/api/users/[id]/route.ts`
- UI: `src/app/dashboard/accounts/page.tsx`, `src/components/accounts-client.tsx`

## Model data (Prisma `User`)
| Field | Tipe | Keterangan |
|---|---|---|
| `role` | `ADMIN \| OPERATOR` | admin = akses penuh |
| `isActive` | bool | false = sesi ditolak langsung |
| `allBotsAccess` | bool | operator boleh akses semua bot (tanpa filter) |
| `allowedBots` | `String[]` | whitelist botId bila `allBotsAccess=false` |
| `allPagesAccess` | bool | operator boleh akses semua halaman (default `true`) |
| `allowedPages` | `String[]` | whitelist slug halaman bila `allPagesAccess=false` |

## Interface Publik (`session.ts`)
| Export | Tipe | Dipakai oleh |
|---|---|---|
| `getSessionUser()` | fn → `User \| null` | semua route handler |
| `getAdminUser()` | fn → `User \| null` | route yang hanya admin |
| `botFilterFor(user)` | fn → Prisma filter | query `Bot` |
| `botIdFilterFor(user)` | fn → Prisma filter | query `Conversation`, `ResponseMetric`, dll |
| `canAccessPage(user, page)` | fn → bool | middleware halaman |
| `requirePageAccess(page)` | fn → `User` atau redirect | server component |
| `unauthorized()` / `forbidden()` | fn → NextResponse | response helper |

## Logika Inti (MENGAPA)
- **Izin dibaca per-request dari DB** (bukan dari JWT): perubahan `allowedBots`/
  `isActive` langsung berlaku tanpa tunggu token expired. JWT hanya menyimpan `userId`.
- **`allBotsAccess` vs `allowedBots`**: operator biasa di-filter lewat `botIdFilterFor`
  (return `{ in: [...] }`); admin/`allBotsAccess` return `undefined` (tanpa filter
  Prisma → semua data).
- **`allPagesAccess` menggantikan fail-open "kosong=semua"** (sejak 2026-06-19):
  `canAccessPage` & sidebar `canSee` pakai flag `allPagesAccess` (mirror `allBotsAccess`).
  `allPagesAccess=true` → semua halaman; `false` → hanya `allowedPages` (OFF tanpa pilih
  apa pun = tidak ada akses, BUKAN lagi semua). Default kolom `true`; migrasi
  `20260619000000_all_pages_access` set `false` untuk operator yang sudah punya
  `allowedPages` agar batasan lama tetap. UI: switch "Akses semua halaman" di
  `accounts-client` (pola sama dgn switch bot).
- **`isActive` guard di `getSessionUser`**: user dinonaktifkan admin → sesi langsung
  ditolak meski token JWT masih valid. Tidak perlu blacklist token.
- **Admin tak bisa dihapus diri sendiri** (`DELETE /users/[id]` tolak bila
  `params.id === currentUser.id`).

## Pola penggunaan di route handler
```ts
// Hanya user terautentikasi
const user = await getSessionUser();
if (!user) return unauthorized();

// Hanya admin
const user = await getAdminUser();
if (!user) return forbidden();

// Filter data per bot
const filter = botIdFilterFor(user); // undefined = semua, { in: [...] } = filter
await prisma.conversation.findMany({ where: { botId: filter } });
```

## Dependensi
| Dari | Yang dipakai |
|---|---|
| `src/lib/auth.ts` | `verifySessionToken`, `SESSION_COOKIE`, `hashPassword` |
| `@prisma/client` | `User` type |
| `next/headers` | `cookies()` |
| `next/navigation` | `redirect()` |

## Dipakai oleh
Hampir semua route handler — setiap endpoint perlu `getSessionUser()` atau
`getAdminUser()` sebagai guard pertama.

## Area Berisiko
- `allowedPages` hanya dicek di server component (`requirePageAccess`). Route API
  tidak otomatis diproteksi oleh `allowedPages` — developer wajib tambah guard sendiri.
- `botIdFilterFor` return `undefined` untuk admin → query tanpa filter Prisma. Jika
  developer lupa branching, operator bisa akses data semua bot.

## Belum Dipahami
- [ ] Invalidasi sesi aktif saat password diubah (saat ini token lama tetap valid
  sampai 7 hari).
