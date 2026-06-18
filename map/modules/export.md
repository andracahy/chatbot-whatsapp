# Modul: Export

> **Tanggung jawab**: Konversi data percakapan/pesan ke format CSV agar bisa
> dibuka di Excel tanpa encoding rusak.
> **Last updated**: 2026-06-18

## Lokasi
- Source: `src/lib/export/csv.ts`
- API: `/api/conversations/[id]/export` (GET → unduh CSV satu percakapan)

## Interface Publik
| Export | Tipe | Dipakai oleh |
|---|---|---|
| `toCsv(rows, headers)` | fn → string | `/api/conversations/[id]/export` |

`rows` = array objek, `headers` = urutan kolom yang tampil di CSV.  
Return value sudah menyertakan **UTF-8 BOM** (`﻿`) agar Excel Windows tidak
salah baca karakter Indonesia.

## Logika Inti (MENGAPA)
- **BOM di awal**: Excel Windows default ke Windows-1252; tanpa BOM, huruf
  seperti "ä/ü" atau emoji bisa muncul sebagai karakter aneh. BOM memaksa
  Excel membaca sebagai UTF-8.
- **Tanpa dependency**: `csv.ts` tidak memakai library eksternal — pure string
  join. Menghindari semua edge case library yang sering berbeda perilakunya
  di lingkungan Windows NAS.
- **Escaping `cell()`**: nilai yang mengandung koma, kutip, atau newline
  dibungkus tanda kutip ganda; kutip di dalam di-escape menjadi `""`.

## Dependensi
- Tidak ada dependensi internal — murni util murni.

## Dipakai oleh
- `src/app/api/conversations/[id]/export/route.ts` — query pesan dari Prisma,
  bentuk `rows`, panggil `toCsv`, kirim sebagai `text/csv`.
