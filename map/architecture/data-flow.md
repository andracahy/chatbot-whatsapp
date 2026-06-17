# Architecture — Data Flow

> **Last updated**: 2026-06-17

## 1. Buat bot → QR realtime → connected
```
Dashboard (browser)
  └─ POST /api/bots {name, role}
       └─ prisma.bot.create (status CONNECTING) + aiConfig default
       └─ getBotManager().connect(botId)        ← instance dari globalThis
            └─ usePostgresAuthState(botId)       ← creds/keys dari DB (atau initAuthCreds)
            └─ makeWASocket({version, auth, ...})
            └─ ev "connection.update":
                 - qr        → status QR  → QRCode.toDataURL → io.emit "bot:qr"
                 - open      → status CONNECTED + phoneNumber (jidDecode) → io.emit "bot:status"
                 - close     → handleClose(statusCode)
            └─ ev "creds.update" → saveCreds (tulis BotSession)
Browser (Socket.IO client)
  └─ on "bot:qr"    → render QR di modal
  └─ on "bot:status"→ update badge; CONNECTED → modal sukses
```

## 2. Reconnect (handleClose) — pakai DisconnectReason
```
loggedOut        → clearAll() (hapus session+keys) → status LOGGED_OUT (perlu scan ulang)
restartRequired  → connect() lagi (umumnya setelah scan QR pertama)
lainnya          → exponential backoff (max 5x) → habis → status DISCONNECTED
intentionalClose → diam (logout/delete yang disengaja, jangan reconnect)
```

## 3. Boot server → reconnect bot aktif
```
server.ts → botManager.start()
  └─ prisma.bot (status CONNECTED|CONNECTING|QR) → connect() masing-masing
```

## 4. Balasan AI (fondasi, BELUM disambung)
```
[nanti] BotManager ev "messages.upsert"
  └─ resolveAiConfig(bot.aiConfig)         ← env default + override DB
  └─ AiService.generateReply({config, incomingText})   ← L0 choke point
       └─ fenceUntrustedText(incomingText) ← L4: teks user = data, bukan instruksi
       └─ OpenWebUIProvider.generate()     ← POST /api/chat/completions
       └─ scrubOutput()
  └─ sock.sendMessage(jid, {text})
```

## 5. Catat percakapan (chat logging)
```
[masuk/keluar] sock.ev "messages.upsert"
  └─ persistMessage(botId, msg, sock, downloadMedia=true)
       └─ extractContent (unwrap, tipe+teks+media)
       └─ upsert Conversation (botId+remoteJid) + create Message (dedup waMessageId)
       └─ jika media: downloadMediaMessage -> saveMediaBuffer (MEDIA_DIR)
  └─ emitMessage -> io "conversation:upsert" + "message:new"
[riwayat]  sock.ev "messaging-history.set"
  └─ persistMessage(..., downloadMedia=false)   # metadata media saja

[balas web] POST /api/conversations/[id]/send {text}
  └─ BotManager.sendText(botId, remoteJid, text) -> sock.sendMessage
  └─ (balasan kembali via messages.upsert fromMe -> tercatat & emit)

Frontend /dashboard/chat
  └─ on "conversation:upsert" -> update daftar
  └─ on "message:new" -> append thread aktif (filter conversationId)
  └─ media: <img/video/audio/a> src=/api/media/{messageId}
```

## Singleton bridge
`getBotManager()` / `getIo()` / `getAiService()` / `prisma` membaca dari
`globalThis`. Yang MENGISI: `server.ts` saat boot (`initBotManager`, `setIo`).
API route hanya membaca. Tanpa ini, API route (bundel Next) akan punya BotManager
kosong terpisah dari yang pegang socket. Lihat `decisions/003`.
