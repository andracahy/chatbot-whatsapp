# 002 — Prisma 6 (bukan 7)

> **Status**: Accepted
> **Tanggal**: 2026-06-17

## Konteks
Prisma 7 (terbaru) menghapus `url` dari `datasource` di schema dan mewajibkan
`prisma.config.ts` + driver-adapter (`@prisma/adapter-pg`) untuk koneksi.

## Keputusan
Pin Prisma ke **^6** (client + CLI). `url = env("DATABASE_URL")` tetap di schema.

## Alasan
Untuk MVP, kompleksitas driver-adapter + config baru tidak memberi nilai. Prisma 6
matang, dokumentasi banyak, pola standar.

## Konsekuensi
**Positif:** setup minimal, `prisma migrate/seed` langsung jalan.
**Negatif:** suatu saat perlu migrasi ke 7 (driver-adapter) bila ingin fitur v7.

## Alternatif yang Ditolak
| Opsi | Alasan ditolak |
|---|---|
| Prisma 7 + adapter-pg | overhead config untuk MVP, tanpa manfaat jelas sekarang |
