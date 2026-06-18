# 007 — Database eksternal (MySQL) terpisah dari DB utama

> **Status**: Accepted
> **Tanggal**: 2026-06-18

## Konteks
App butuh data dari sistem lain: **SmartJMP** & **Alvamitra** (mis. data produk).
Keduanya **MySQL** dan skemanya dikelola tim lain. DB utama chatbot tetap
**Postgres** (Prisma + migrasi). Perlu read **dan** write ke DB eksternal.

## Keputusan
Multi-database: **1 Postgres (Prisma)** untuk domain chatbot + **N MySQL** untuk
DB eksternal lewat driver **`mysql2`** (pool per DB), connection string di `.env`
(`SMARTJMP_DATABASE_URL`, `ALVAMITRA_DATABASE_URL`).
- Akses lewat `src/lib/external-db/` (`mysql-pool.ts` factory + 1 modul per DB).
- Pool di-cache di `globalThis` (pola sama prisma/io — hindari pool ganda lintas
  custom-server & Next routes, lihat `decisions/003`).
- Koneksi **lazy**: error hanya saat fungsi dipanggil, app tetap boot tanpa env.

## Alasan
- **`mysql2` lebih ringan dari Prisma multi-client** untuk skema yang bukan kita
  kelola: tak perlu introspeksi (`db pull`) + generate client kedua. Cukup query
  kolom yang dibutuhkan.
- **Prisma tetap untuk DB utama** — migrasi & type-safety penuh di domain sendiri.
- **`namedPlaceholders`** (`:nama`) → query aman dari SQL injection tanpa string concat.
- Pisah file per DB → batas domain jelas, mudah cari query SmartJMP vs Alvamitra.

## Konsekuensi
**Positif:**
- Tambah DB eksternal = tambah env + 1 modul tipis. Blast radius kecil.
- DB utama tak terpengaruh; pool eksternal tak dibuat bila env kosong.

**Negatif / Trade-off:**
- Query MySQL **tidak type-safe otomatis** (tipe baris ditulis manual) — risiko
  drift bila skema eksternal berubah. Mitigasi: tipe per fungsi + uji.
- Tanggung jawab koneksi/timeout DB tim lain ada di kita (set `connectionLimit`
  konservatif = 5 agar tak rakus koneksi mereka).
- Write ke DB orang lain berisiko — pastikan izin & efek samping dipahami.

## Alternatif yang Ditolak
| Opsi | Alasan ditolak |
|---|---|
| Prisma multi-client (MySQL) | Berat: introspeksi + client kedua untuk skema bukan milik kita |
| Satu Prisma multi-provider | Prisma 1 datasource per schema; provider beda butuh client beda |
| Akses via HTTP API tim lain | Belum ada API; mereka MySQL langsung (keputusan user) |
