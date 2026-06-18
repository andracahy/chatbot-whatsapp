# Modul: Access Control (filter pesan masuk)

> **Tanggung jawab**: Tentukan apakah satu nomor (JID) boleh dibalas bot. Blacklist.
> **Last updated**: 2026-06-18

## Lokasi
- Source: `src/lib/ai/access-control.ts`. Model: `AccessControl`.
- Admin: `GET|POST /api/access-control` + `DELETE /[id]`.
- **Shortcut header chat**: `POST|DELETE /api/conversations/[id]/blacklist` —
  blokir/lepas dari tombol di header (operator), reuse model yang sama (PER_BOT).
- Dipakai di gate auto-reply: `auto-reply.ts` (DIRECT only). Lihat `ai-reply.md` gate #4.

## Interface Publik
| Export | Tipe | Dipakai oleh |
|---|---|---|
| `isConversationBlocked(conv)` | fn → bool | auto-reply gate DIRECT + single GET conv |
| `buildBlockedChecker(botIds)` | fn → predikat sinkron | list/search/page conv (hindari N+1) |
| `conversationIdentifiers(conv)` | fn → digit[] (LID + PN) | endpoint blacklist + cek di atas |
| `normalizeIdentifier(jid)` | fn → digit nomor | POST entry admin + identifiers |

## Logika Inti (MENGAPA)
- **Blacklist-only (whitelist dibuang)**: ada di daftar blokir → DENY; selain itu
  ALLOW. Keputusan menyederhanakan dari mode whitelist (changelog 2026-06-17
  "blacklist-only"). Whitelist butuh maintenance tiap kontak baru; blokir spam lebih praktis.
- **Scope GLOBAL vs PER_BOT**: GLOBAL blokir di semua bot; PER_BOT butuh `botId`
  (bot SALES & SUPPORT bisa beda daftar blokir).
- **Normalisasi JID → digit**: device/suffix berubah tapi nomor sama
  (`62812..@s.whatsapp.net:device1` → `62812..`) supaya matching konsisten.
- **LID vs PN dicakup keduanya** (`conversationIdentifiers`): gate auto-reply
  memakai `conversation.remoteJid` (bisa `@lid`), sedangkan tombol header punya
  `phoneNumber` hasil resolve — digit LID ≠ digit PN. Blokir dibuat untuk KEDUA
  identifier & cek juga keduanya, jadi blokir lewat header pasti nendang di gate.
- **Tombol header bisa pilih scope** (dropdown `BlockMenu`): "Hanya bot ini"
  (PER_BOT) atau "Semua bot" (GLOBAL). POST `{scope}` bersifat **"pindah scope"
  (radio)**: memilih satu scope MENGHAPUS scope lawan untuk nomor itu (GLOBAL→hapus
  semua PER_BOT; PER_BOT→hapus GLOBAL) supaya pilihan benar-benar berlaku. (Dulu
  idempoten tak-hapus-lawan → bug: dari GLOBAL tak bisa turun ke PER_BOT karena
  GLOBAL menang.) "Lepas blokir" (DELETE) hapus PENUH: GLOBAL + PER_BOT(bot ini).
  `conversationBlockScope` hitung scope efektif (**GLOBAL menang**);
  `buildBlockedChecker` versi batch untuk list/search/page. `ConversationView`
  simpan `blocked` + `blockScope` (UI tandai scope aktif dgn centang).
  `BlockMenu` pakai dropdown solid (`bg-surface`, bukan `.panel` transparan).
- **Grup tak terblokir di sini**: gate hanya cek DIRECT; `isConversationBlocked`
  juga return false bila tak ada identifier. Grup disaring di layer lain
  (`groupMentionEnabled`). Tombol header pun hanya muncul utk DIRECT.
- **Dua entri (LID+PN) digabung di settings**: satu blokir dari header membuat 2
  row AccessControl (LID & PN) demi matching yang pasti, tapi membingungkan di list.
  Solusi UI-only: `note` diisi PN ternormalisasi (unik per nomor, fallback nama) →
  settings-client mengelompokkan entri ber-`note`+scope+bot yang sama jadi 1 baris,
  label = `note` (nomor asli), "Hapus" menghapus semua id di grup. Entri input
  manual (note null) tetap berdiri sendiri. Tetap 2 row di DB — hanya tampilan rapi.
- **Silent, bukan error**: pesan dari nomor blokir TETAP tercatat di DB (audit) —
  hanya AI yang diam (`return []` di auto-reply).

## Gotchas
- Normalisasi buang non-digit → format tak standar bisa salah-match.
- Tidak ada rate-limit per identifier (hanya block/allow); rate-limit ada di modul lain (`rate-limit.ts`).
