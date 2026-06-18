# Modul: Media Utils (Audio & Avatar)

> **Tanggung jawab**: Dua helper Baileys I/O yang berdiri sendiri — transcode
> audio ke format WhatsApp voice note, dan cache foto profil kontak.
> **Last updated**: 2026-06-18

## Lokasi
- `src/lib/baileys/audio.ts` — transcode audio → OGG/Opus via ffmpeg
- `src/lib/baileys/avatar.ts` — fetch & cache foto profil WA ke disk

---

## Audio (`audio.ts`)

### Interface Publik
| Export | Tipe | Dipakai oleh |
|---|---|---|
| `toVoiceOgg(input: Buffer)` | fn → `Promise<Buffer>` | `/api/conversations/[id]/send-media` |

### Logika Inti
- **Kenapa ffmpeg**: WhatsApp voice note wajib OGG/Opus mono 48kHz. Browser
  merekam via `MediaRecorder` (WebM/Opus) — format container berbeda. `ffmpeg-static`
  di-bundle agar tidak butuh instalasi manual di Synology NAS.
- **Streaming stdin/stdout** (tanpa file temp): voice note kecil (< beberapa MB)
  → aman, tidak perlu `tmp/`. Menghindari race condition dan permission issue di NAS.
- **Mono 32kbps**: cukup untuk suara, ukuran kecil, sesuai batas WA.

### Dependensi
- `ffmpeg-static` — binary ffmpeg yang di-bundle ke node_modules

---

## Avatar (`avatar.ts`)

### Interface Publik
| Export | Tipe | Dipakai oleh |
|---|---|---|
| `avatarStale(updatedAt)` | fn → bool | `bot-manager.ts`, `message-store.ts` |
| `refreshAvatar(opts)` | fn → Promise\<void\> | `bot-manager.ts`, `message-store.ts` |

`opts`: `{ botId, conversationId, jid, sock, phone? }`

### Logika Inti
- **TTL 24 jam**: foto profil tidak diambil setiap pesan masuk. `avatarStale()`
  cek `avatarUpdatedAt` — true bila belum pernah atau > 24 jam.
- **LID → PN sebelum query**: WA tidak merespons `profilePictureUrl` untuk `@lid`.
  Urutan resolve: (1) `signalRepository.lidMapping.getPNForLID()` (mapping sinyal
  Baileys); (2) fallback `phone` tersimpan di DB. Gagal keduanya → negative cache
  (`avatarPath: null`).
- **Byte di disk, bukan URL**: URL CDN WA kedaluwarsa dalam hitungan jam. Unduh
  buffer → simpan via `saveMediaBuffer` → simpan path. Gambar tetap bisa ditampilkan
  meski session WA offline.
- **Fire-and-forget**: `refreshAvatar` selalu dipanggil dengan `void` — gagal/timeout
  tidak melempar error ke pemanggil. Pesan tetap diproses meski avatar gagal.
- **Negative cache**: bila URL kosong/timeout/download gagal → tetap update
  `avatarUpdatedAt` (dengan `avatarPath: null`). Mencegah retry setiap pesan
  selama TTL.

### Dependensi
| Dari | Yang dipakai |
|---|---|
| `src/lib/baileys/media.ts` | `saveMediaBuffer` |
| `src/lib/db.ts` | `prisma` |
| `@whiskeysockets/baileys` | `WASocket`, `profilePictureUrl` |

### Dipakai oleh
- `src/lib/baileys/bot-manager.ts` — saat percakapan pertama dibuat (bot connect)
- `src/lib/baileys/message-store.ts` — setiap pesan masuk bila avatar stale
