# 005 — History sync + strategi media

> **Status**: Accepted
> **Tanggal**: 2026-06-17

## Konteks
User ingin halaman chat mencatat SEMUA percakapan (customer/bot/grup), termasuk
riwayat lama jika memungkinkan, dan menyimpan media (gambar/dokumen/voice).
Pertimbangan: Synology storage terbatas; history sync Baileys diakui best-effort
(banyak bug upstream); v7 men-drop history diam-diam jika `syncFullHistory:false`
tanpa `shouldSyncHistoryMessage`.

## Keputusan
1. **`syncFullHistory: true`** di makeWASocket → WhatsApp kirim riwayat via
   `messaging-history.set`. Persist best-effort, tidak dijanjikan lengkap.
2. **Media diunduh HANYA untuk pesan live** (`messages.upsert`). Pesan dari
   history sync: simpan metadata saja (`mediaPath` null).
3. `fetchMessageHistory` (on-demand) TIDAK dipakai (flaky di upstream).
4. Media disimpan di filesystem (`MEDIA_DIR`, Docker volume), bukan di DB.

## Alasan
- Unduh ribuan media historis saat connect bisa membekukan Synology (I/O +
  bandwidth + storage). Metadata cukup untuk "mencatat percakapan".
- File di disk + path di DB lebih hemat & mudah di-serve via `/api/media/[id]`
  daripada blob di Postgres.

## Konsekuensi
**Positif:** percakapan baru lengkap (teks+media), riwayat lama tercatat (teks +
label media), storage terkendali.
**Negatif / Trade-off:**
- Media pesan lama tidak tampil (hanya label `[image]` dst) sampai fitur unduh
  on-demand dibuat.
- History sync bisa tidak lengkap (di luar kendali kita).
- Beban DB sesaat saat connect (banyak insert history).

## Alternatif yang Ditolak
| Opsi | Alasan ditolak |
|---|---|
| Unduh semua media termasuk history | berat untuk Synology |
| Simpan media sebagai blob di Postgres | boros DB, sulit di-serve |
| `syncFullHistory:false` | v7 drop history diam-diam |
| fetchMessageHistory on-demand | flaky/no-response (bug upstream) |
