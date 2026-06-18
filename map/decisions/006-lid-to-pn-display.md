# 006 — Resolusi LID → Nomor Telepon (PN) untuk display chat

> **Status**: Accepted
> **Tanggal**: 2026-06-18

## Konteks
Baileys v7 (7.0.0-rc13) makin sering memberi `remoteJid` berupa **LID**
(`<id>@lid`, mis. `148649136914603@lid`) untuk chat 1-1, bukan PN
(`<nomor>@s.whatsapp.net`). LID adalah identitas privасy-preserving, **bukan**
nomor telepon. Akibatnya chat logs menampilkan `+148649136914603` (LID) — bukan
nomor asli customer. User ingin nomor telepon yang tampil.

## Keputusan
**Jangan ubah `remoteJid`.** Tambah kolom display terpisah
`Conversation.phoneNumber` (digits) dan resolve PN saat persist pesan:
1. **Primary (sinkron)**: `msg.key.remoteJidAlt` — Baileys menaruh PN di sini saat
   `remoteJid` adalah LID untuk chat non-grup (`decode-wa-message.js`). Tanpa
   lookup async.
2. **Fallback (async, fire-and-forget)**: `sock.signalRepository.lidMapping
   .getPNForLID(lid)` — store mapping yang Baileys isi otomatis saat pesan masuk
   (envelope LID↔PN). Dipakai bila alt tak ada (mis. history sync).

UI (`chat-client.tsx`) menampilkan `phoneNumber ?? jidUser(remoteJid)`.

## Alasan
- **`remoteJid` adalah kunci routing & unique key** (`@@unique[botId,remoteJid]`,
  target `sock.sendMessage`, dedup pesan). Mengubahnya = risiko kirim gagal,
  duplikасi conversation, dan pecah riwayat. PN hanya kebutuhan **display**, jadi
  pisahkan dari identitas teknis.
- **`remoteJidAlt` gratis & sinkron** — sudah ada di pesan, tak perlu round-trip.
- **Fire-and-forget fallback** mengikuti pola resolusi nama grup yang sudah ada
  (tak memblok jalur persist).

## Konsekuensi
**Positif:**
- Nomor asli tampil tanpa menyentuh logika kirim/dedup. Blast radius minimal.
- `remoteJid`-based send & SLA tracker tetap utuh.

**Negatif / Trade-off:**
- `phoneNumber` bisa **null sementara** sampai ada pesan yang membawa alt /
  mapping ter-resolve → UI fallback ke LID dulu (degradasi anggun).
- Conversation LID **lama** (sebelum fitur) baru terisi saat pesan masuk
  berikutnya (tak ada backfill batch — butuh socket hidup + mapping diketahui).

## Alternatif yang Ditolak
| Opsi | Alasan ditolak |
|---|---|
| Ganti `remoteJid` jadi PN | Pecah routing/dedup/SLA; LID kadang wajib utk kirim |
| `onWhatsApp()`/USync tiap pesan | Round-trip jaringan per pesan; alt sudah cukup |
| Resolve hanya di UI (tanpa simpan) | Tak ada sumber PN di client; perlu store server |
