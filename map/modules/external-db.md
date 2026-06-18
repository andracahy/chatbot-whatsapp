# Modul: External DB (MySQL SmartJMP & Alvamitra)

> **Tanggung jawab**: Akses (read+write) ke DB eksternal MySQL, terpisah dari
> Postgres utama (Prisma). Lihat `decisions/007`.
> **Last updated**: 2026-06-18

## Lokasi
- Factory pool: `src/lib/external-db/mysql-pool.ts` (`getMysqlPool`)
- Per DB: `src/lib/external-db/smartjmp.ts`, `external-db/alvamitra.ts`
- Env: `SMARTJMP_DATABASE_URL`, `ALVAMITRA_DATABASE_URL` (format `mysql://...`)

## Interface Publik
| Export | Tipe | Catatan |
|---|---|---|
| `getMysqlPool(key, envVar)` | fn → `mysql.Pool` | factory; pool di-cache globalThis |
| `smartjmpDb()` / `alvamitraDb()` | fn → `mysql.Pool` | pool per DB |
| `findNamaByPhone(waPhone)` | fn → `string\|null` | display-name (Alvamitra `tb_data_pengguna`) |
| `getSmartjmpProducts()` dll | fn (TEMPLATE) | smartjmp masih contoh — ganti tabel/kolom asli |

## Logika Inti (MENGAPA)
- **`mysql2` (bukan Prisma)** untuk DB eksternal: skema bukan milik kita, tak perlu
  introspeksi/generate client kedua. Prisma tetap untuk DB utama. (decisions/007)
- **Pool di `globalThis`**: custom server & Next routes instance terpisah →
  hindari pool ganda (pola prisma/io, decisions/003).
- **Lazy + env-driven**: pool baru dibuat saat fungsi dipakai; app boot walau env
  kosong. Error jelas menyebut nama env bila belum diisi.
- **`namedPlaceholders` (`:nama`)**: bind param → aman SQL injection.

## Area Berisiko
- Tipe baris ditulis MANUAL (`RowDataPacket`) → bisa drift bila skema eksternal
  berubah. Tak ada migrasi/validasi otomatis.
- Write ke DB tim lain: pahami izin & efek samping sebelum insert/update.
- `connectionLimit: 5` sengaja kecil — jangan naikkan tanpa koordinasi pemilik DB.

## Gotchas
- File query saat ini **TEMPLATE** (tabel `products` contoh). Wajib disesuaikan ke
  skema asli SmartJMP/Alvamitra sebelum dipakai produksi.
- Butuh dependency `mysql2` (sudah terpasang).

## Belum Dipahami / Perlu Investigasi
- [ ] Skema asli SmartJMP & Alvamitra (tabel/kolom produk dll) — belum diketahui.
- [ ] Apakah perlu TLS/SSL ke DB eksternal (tambah opsi `ssl` di pool).
