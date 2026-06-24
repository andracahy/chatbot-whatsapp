# 008 — Prioritas display name percakapan

> **Status**: Accepted
> **Tanggal**: 2026-06-18

## Konteks
Halaman percakapan perlu menampilkan nama pengguna, bukan LID/nomor. Sumber nama
ada beberapa dengan keandalan berbeda: DB internal Alvamitra (`tb_data_pengguna`),
address-book WhatsApp (contact sync), pushName, dan terakhir nomor/JID.

## Keputusan
Resolusi dengan **rank prioritas** (disimpan di `Conversation.nameSource`):
1. **Alvamitra** (`tb_data_pengguna`) — `Nama_Depan + Nama_Belakang`
2. **Contact sync** (`WhatsAppContact.name` dari event `contacts.*`)
3. **pushName** (`msg.pushName`)
4. nomor telepon · 5. JID/LID — **fallback di UI** (`name ?? phoneNumber ?? jidUser`)

Aturan kunci:
- **Nama numerik ditolak** (update 2026-06-24): WA mengirim nomor ter-mask privasi
  ("+62••••••06") sebagai `name` kontak yang TAK tersimpan di address-book bot. Itu bukan
  nama → `isNumericName()` (`lib/phone.ts`, ada digit tanpa huruf) menyaringnya di contact-sync
  (`persistContacts`) DAN resolusi (`pickName`: kontak + pushName). Hasil: fallback ke nomor
  PENUH di UI (lebih berguna utk CS) ketimbang nomor disensor. Migrasi `20260624080000` bersihkan
  data lama (`name`/`nameSource` → null bila numerik).
- **Match Alvamitra by NOMOR TELEPON** (`Nomor_Telpon`), BUKAN LID. Kolom `lid`
  ada di tabel tapi **kosong di semua 2787 baris** (dicek 2026-06-18). Nomor
  dinormalisasi (buang `+`/spasi/`-`, kandidat `62/0/polos`) di kedua sisi.
- Resolusi Alvamitra jalan **sekali per percakapan** (saat `nameSource` masih
  null) → tak query DB eksternal berulang. `nameSource` selalu di-set non-null
  setelah resolusi (penanda "sudah dicoba").
- `nameSource` rank mencegah sumber rendah menimpa yang tinggi (contact tak
  menimpa Alvamitra). Disimpan → render tak perlu lookup ulang.

## Alasan
- **Nomor telepon = satu-satunya kunci yang terisi** di kedua sistem (kolom `lid`
  Alvamitra kosong). Match by nama/email/JID eksplisit dilarang (spec).
- **Cache di `Conversation.name` + bound 1x** menjaga pipeline pesan ringan &
  tak membebani DB prod tim lain.
- **Fallback di UI** (bukan disimpan) untuk nomor/JID → selalu ada yang tampil
  tanpa baris DB khusus.

## Konsekuensi
**Positif:** nama akurat dari sumber paling tepercaya; query eksternal minimal.
**Negatif / Trade-off:**
- Nama bisa "naik" sesaat (pushName → Alvamitra) karena resolusi fire-and-forget.
- Rename kontak setelah resolusi awal hanya ter-update lewat `contacts.update`
  (bukan `contacts.upsert` massal — hindari scan ribuan baris saat sync).
- Bila `Nomor_Telpon` kotor/typo di Alvamitra, match bisa meleset → fallback.

## Alternatif yang Ditolak
| Opsi | Alasan ditolak |
|---|---|
| Match by kolom `lid` Alvamitra | Kosong di semua baris (tak berguna saat ini) |
| Lookup Alvamitra tiap pesan | Bebani DB prod tim lain; tak perlu (cache) |
| Simpan nomor/JID fallback ke DB | UI sudah bisa derive; hindari tulis redundan |
