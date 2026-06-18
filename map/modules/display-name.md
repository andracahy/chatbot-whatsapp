# Modul: Display Name (resolusi nama percakapan)

> **Tanggung jawab**: Tentukan nama yang tampil di chat dengan prioritas
> Alvamitra → contact sync → pushName → nomor → JID. Lihat `decisions/008`.
> Berlaku untuk percakapan DIRECT & nama pengirim di GRUP.
> **Last updated**: 2026-06-18

## Lokasi
- Orkestrasi: `src/lib/baileys/display-name.ts` (`resolveInitialName`,
  `upgradeConversationName`, `rankOf`)
- Query Alvamitra: `src/lib/external-db/alvamitra.ts` (`findNamaByPhone`)
- Normalisasi nomor: `src/lib/phone.ts` (`phoneCandidates`, `nationalSignificant`)
- Pemicu: `src/lib/baileys/message-store.ts` (saat persist — DIRECT via
  `resolveInitialName`, pengirim GRUP via `resolveSenderName` + `groupSenderPhone`) +
  `bot-manager.ts` (handler `contacts.upsert/update/.set`, `persistContacts`)
- Simpan: `Conversation.name` + `Conversation.nameSource`; `Message.senderName`
  (nama pengirim grup terresolusi); `WhatsAppContact` (cache kontak)

## Interface Publik
| Export | Tipe | Dipakai |
|---|---|---|
| `resolveInitialName({conversationId,botId,jid,currentName,phone})` | fn (fire-forget) | message-store saat `nameSource===null` (DIRECT) |
| `resolveSenderName({botId,jid,phone,pushName})` | fn → `string\|null` | message-store: nama pengirim GRUP (live) |
| `upgradeConversationName(id, current, {name,source})` | fn | contacts.update (rank-guarded) |
| `findNamaByPhone(waPhone)` | fn → `string\|null` | dipanggil via cache di `pickName` |

Inti `pickName()` (private) berisi rantai prioritas Alvamitra→kontak→pushName;
dipakai bersama `resolveInitialName` (DIRECT, tulis Conversation) &
`resolveSenderName` (grup, hanya return). Cache Alvamitra in-memory by nomor
(TTL 1 jam, +negatif) → tak query DB prod tiap pesan.

## Logika Inti (MENGAPA)
- **Match Alvamitra by NOMOR TELEPON, bukan LID** — kolom `lid` di
  `tb_data_pengguna` kosong semua (2787 baris dicek). Normalisasi kedua sisi
  (62/0/polos, buang +/spasi/-). Kolom asli: `Nama_Depan`, `Nama_Belakang`,
  `Nomor_Telpon`. (decisions/008)
- **Bound 1x per percakapan**: resolusi jalan saat `nameSource===null`, lalu
  `nameSource` di-set non-null → tak query DB prod berulang. Cache di `name`.
- **Rank prioritas** (alvamitra>contact>pushname): `upgradeConversationName`
  menolak sumber rendah menimpa tinggi. Fallback nomor/JID dihitung di UI
  (`convTitle`/`convNumber`), tidak disimpan.
- **Contact sync**: `contacts.upsert`/history `.set` hanya SIMPAN `WhatsAppContact`
  (hindari scan ribuan conversation). `contacts.update` (delta kecil) boleh
  upgrade nama percakapan. Saat pesan masuk, `resolveInitialName` membaca
  `WhatsAppContact` untuk prioritas 2.

## Area Berisiko
- `findNamaByPhone` query DB **production** tim lain (read). Fire-and-forget +
  `connectTimeout` 8s; kegagalan → fallback diam (tak ganggu pipeline pesan).
- Resolusi fire-and-forget → beberapa pesan cepat di awal bisa memicu >1 query
  (race sebelum `nameSource` ter-commit). Bounded kecil.

## Gotchas
- WA number untuk match diambil dari `Conversation.phoneNumber` (hasil LID→PN,
  decisions/006) atau `jidUser(remoteJid)` bila remoteJid PN. LID tanpa PN
  ter-resolve → Alvamitra dilewati (fallback pushName).
- Tambah kolom `nameSource` butuh `prisma generate` + restart (EPERM bila dev hidup).
- `WhatsAppContact` baru terisi setelah event `contacts.*` (tergantung sync WA).

## Belum Dipahami / Perlu Investigasi
- [ ] Seberapa sering WA mengirim `contacts.*` di v7 (ketersediaan address-book name).
- [ ] Apakah Alvamitra akan mengisi kolom `lid` ke depan (bisa jadi match lebih andal).
