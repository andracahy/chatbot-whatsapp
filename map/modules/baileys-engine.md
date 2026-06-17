# Modul: Baileys Engine

> **Tanggung jawab**: Kelola semua koneksi WhatsApp (lifecycle, QR, reconnect, session).
> **Last updated**: 2026-06-17

## Lokasi
- Source: `src/lib/baileys/`
- Entry: `bot-manager.ts` (`getBotManager()`, `initBotManager()`),
  `auth-state.ts` (`usePostgresAuthState()`)

## Interface Publik
| Export | Tipe | Digunakan oleh |
|---|---|---|
| `initBotManager(emitter)` | fn (boot) | `server.ts` |
| `getBotManager()` | fn → `BotManager` (globalThis) | API routes |
| `BotManager.connect(botId)` | method | create/reconnect bot |
| `BotManager.logout(botId)` | method | logout (hapus session) |
| `BotManager.deleteBot(botId)` | method | hapus bot (cascade) |
| `BotManager.start()` | method | reconnect bot aktif saat boot |
| `usePostgresAuthState(botId)` | fn | auth state custom ke DB |

## Dependensi
| Dari | Yang dipakai | Catatan |
|---|---|---|
| `@whiskeysockets/baileys` v7 | `makeWASocket`, `DisconnectReason`, `fetchLatestBaileysVersion`, `Browsers`, `jidDecode`, `initAuthCreds`, `BufferJSON`, `proto` | ESM-only; jalan via node bundle, bukan tsx |
| `src/lib/realtime` | `RealtimeEmitter` | emit qr/status (tak terikat Socket.IO) |
| `prisma` | Bot, BotSession, BotSignalKey | session di DB |
| `qrcode` | `toDataURL` | QR → data URL untuk frontend |

## Logika Inti (MENGAPA)
- **Session di DB, bukan file**: `useMultiFileAuthState` DILARANG di produksi
  (I/O berlebih). `usePostgresAuthState` menyimpan creds (`BotSession`) + signal
  keys (`BotSignalKey`) generik mengikuti `SignalDataTypeMap` (otomatis support
  key v7: lid-mapping, device-list, tctoken). Buffer di-serialize `BufferJSON`.
- **Nomor telepon via LID (v7)**: saat `open`, `sock.user.id` = JID nomor (PN),
  terpisah dari `sock.user.lid`. `jidDecode(sock.user.id).user` = nomor. (v6 tak
  bisa ini → alasan utama pakai v7, lihat `decisions/001`.)
- **Reconnect** berbasis `DisconnectReason` (lihat `architecture/data-flow.md#2`):
  loggedOut → clearAll; restartRequired → reconnect; lainnya → backoff max 5x.
- **Singleton globalThis**: socket hidup di proses server. API route hanya panggil
  method instance yang sama. Lihat `decisions/003`.

## Area Berisiko
- `connection.update` handler async: status DB & emit harus konsisten. `setStatusSafe`
  menelan error kalau bot sudah dihapus (race saat delete + close event).
- `intentionalClose` set: WAJIB di-set sebelum `logout()/deleteBot()` agar
  `handleClose` tidak reconnect bot yang sengaja dimatikan.
- `creds.update` dipanggil sering (tiap pesan ubah signal key) → tulis DB. Untuk
  >20 bot perlu pertimbangkan batching.

## Gotchas
- creds awal TIDAK tersimpan sampai `creds.update` pertama (setelah scan). Sebelum
  scan, `BotSession` belum ada — normal.
- `fetchLatestBaileysVersion` butuh jaringan; ada fallback ke versi bundled.

## Belum Dipahami / Perlu Investigasi
- [ ] Handler `messages.upsert` (auto-reply) belum dipasang.
- [ ] Perilaku LID mapping lintas device pada banyak bot — perlu observasi produksi.
