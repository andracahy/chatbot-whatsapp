# Modul: Auth & Session

> **Tanggung jawab**: Login admin, sesi JWT cookie, proteksi route.
> **Last updated**: 2026-06-17

## Lokasi
- `src/lib/auth.ts` — hash password, sign/verify JWT
- `src/lib/session.ts` — baca sesi dari cookie (server)
- `src/proxy.ts` — proteksi route (eks-middleware)
- `prisma/seed.ts` — seed admin dari env
- API: `src/app/api/auth/login`, `.../logout`

## Interface Publik
| Export | Tipe | Dipakai |
|---|---|---|
| `hashPassword/verifyPassword` | fn | seed, login |
| `createSessionToken/verifySessionToken` | fn | login, proxy, session |
| `getSessionUserId()` | fn (async, cookies) | API routes terproteksi |
| `unauthorized()` | fn → 401 | API routes |
| `SESSION_COOKIE` | const `wabot_session` | — |

## Logika Inti (MENGAPA)
- **JWT HS256 (jose) di httpOnly cookie**, bukan session store — single admin,
  stateless, cukup untuk MVP. `AUTH_SECRET` wajib ≥32 char.
- **`proxy.ts` verifikasi JWT inline (jose saja)**, TIDAK impor `auth.ts`, supaya
  bcrypt (Node-only) tidak ikut ke edge runtime. Matcher: `/dashboard/:path*`,
  `/login`.
- **API routes BUKAN di matcher proxy** → tiap route terproteksi cek sendiri via
  `getSessionUserId()`. (proxy hanya jaga halaman.)
- **Login pakai `username`** (bukan email). Field `User.username` unik. Lookup di
  login route by username.
- **Single admin di-seed** dari `ADMIN_USERNAME` (default "admin") + `ADMIN_PASSWORD`
  (upsert, idempotent).
- `AUTH_SECRET` di-generate random (`crypto.randomBytes(48).toString('base64url')`).

## Area Berisiko
- Kalau menambah route API terproteksi baru, JANGAN lupa `getSessionUserId()` —
  proxy tidak menjaganya.
- `secure: true` cookie hanya di production → di dev (http) cookie tetap terkirim.

## Gotchas
- Next 16: `cookies()` async (`await`), `params` di route handler juga Promise.
- Konvensi Next 16: file `proxy.ts` + `export function proxy` (eks `middleware`).
