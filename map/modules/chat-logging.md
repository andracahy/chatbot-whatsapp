# Modul: Chat Logging (Percakapan)

> **Tanggung jawab**: Catat semua pesan (customer/bot/grup) + tampilkan & balas dari web.
> **Last updated**: 2026-06-17

## Lokasi
- Persist: `src/lib/baileys/message-store.ts` (`persistMessage`)
- Media: `src/lib/baileys/media.ts` (`MEDIA_DIR`, `saveMediaBuffer`, `extFromMime`)
- Handler: `src/lib/baileys/bot-manager.ts` (`registerMessageHandlers`, `sendText`)
- API: `src/app/api/conversations/*`, `src/app/api/media/[id]`
- UI: `src/app/dashboard/chat/page.tsx`, `src/components/chat-client.tsx`
- DTO: `src/lib/types.ts` (`ConversationView`, `MessageView`, mapper)

## Model data
- `Conversation` (unik `botId+remoteJid`): 1 chat WA (DIRECT customer / GROUP).
  `phoneNumber` = nomor PN hasil resolve dari LID (display saja, lihat `decisions/006`).
- `Message` (unik `botId+waMessageId`): pesan, arah INBOUND/OUTBOUND, tipe
  TEXT/IMAGE/VIDEO/AUDIO/DOCUMENT/STICKER/OTHER, `mediaPath` (null jika tak diunduh).

## Logika Inti (MENGAPA)
- **`persistMessage` = single source** dipakai oleh live (`messages.upsert`) DAN
  history (`messaging-history.set`). Idempotent via `botId+waMessageId` → dedup
  antara dua sumber otomatis.
- **Media hanya diunduh untuk pesan LIVE** (`downloadMedia:true`). History sync
  hanya metadata (mediaPath null) — mencegah unduh ribuan file historis saat
  connect membekukan Synology. Lihat `decisions/005`.
- **Balas manual**: `POST /api/conversations/[id]/send` → `BotManager.sendText`
  → `sock.sendMessage`. Pesan terkirim kembali via `messages.upsert` (fromMe) →
  tercatat & ter-emit otomatis (tidak perlu insert manual).
- **Realtime**: `emitMessage` mengirim `conversation:upsert` (update daftar) +
  `message:new` (append thread aktif). Frontend filter by conversationId.
- **Media stream**: `/api/media/[id]` baca file dari `MEDIA_DIR` (terproteksi sesi).
- **extractContent** unwrap pembungkus (ephemeral/viewOnce/documentWithCaption)
  dan return null untuk protocol/reaction (tak dicatat).
- **LID → PN display**: `remoteJid` v7 sering `@lid` (bukan nomor). `persistMessage`
  resolve PN ke `phoneNumber`: utamakan `msg.key.remoteJidAlt` (sinkron), fallback
  `sock.signalRepository.lidMapping.getPNForLID()` (fire-and-forget). `remoteJid`
  TIDAK diubah (kunci routing/dedup). UI tampil `phoneNumber ?? jidUser(remoteJid)`.
  Lihat `decisions/006`.

## Dependensi
| Dari | Yang dipakai |
|---|---|
| baileys | `downloadMediaMessage`, event `messages.upsert` & `messaging-history.set`, `sock.sendMessage` |
| prisma | Conversation, Message |
| realtime | `emitMessage` |
| fs (node) | simpan/baca file media (`MEDIA_DIR`, default `./data/media`, Docker = volume) |

## Area Berisiko
- `syncFullHistory: true` → saat connect bisa masuk banyak pesan history (beban DB
  sesaat). Best-effort, tidak dijamin lengkap (keterbatasan Baileys).
- `sendText` lempar "Bot tidak online" kalau socket tak ada → API balas 502.
- Media live download bisa gagal (link expired) → ditangkap, mediaPath tetap null.
- Nama grup belum diambil (perlu `sock.groupMetadata`) → `Conversation.name` grup
  null, UI tampil "Grup".

## Gotchas
- `messageTimestamp` bisa number atau Long → `tsToDate` menangani keduanya.
- Pesan tanpa konten (protocolMessage dll) sengaja TIDAK dicatat.
- `phoneNumber` bisa null sementara (alt/mapping belum ada) → UI fallback ke LID.
  Conversation LID lama terisi saat pesan masuk berikutnya (tak ada backfill batch).
- Tambah kolom Prisma butuh `prisma generate` + **restart server** (DLL query
  engine terkunci proses dev → EPERM bila generate saat server hidup).
- SLA pending list (`dashboard-live-client`) MASIH tampil LID — di luar scope fitur
  ini (sumbernya snapshot tracker, bukan ConversationView).

## Belum Dipahami / Perlu Investigasi
- [ ] Reliabilitas history sync di produksi (beberapa bug upstream).
- [ ] Download media history on-demand (saat user buka pesan lama).
- [ ] Ambil subject grup untuk `Conversation.name`.
