# Map Changelog

---

## 2026-06-17 — Chat logging (catat percakapan customer/bot/grup)

**Trigger**: Permintaan user — halaman chat untuk mencatat semua percakapan,
bisa balas manual, download media, dan sync riwayat lama jika memungkinkan.

**Yang dibangun**:
- Model `Conversation` + `Message` (+ enums) — migrasi `add_chat_logging`
  (dibuat via `prisma migrate diff` karena migrate dev interaktif).
- `message-store.ts` (`persistMessage`, idempotent, dipakai live & history).
- `media.ts` (simpan file ke `MEDIA_DIR`, Docker volume).
- BotManager: `syncFullHistory:true`, handler `messages.upsert` &
  `messaging-history.set`, method `sendText`.
- API: `/api/conversations`, `/[id]/messages`, `/[id]/send`, `/api/media/[id]`.
- UI: `/dashboard/chat` (daftar percakapan + thread + composer) realtime.
- Realtime events `conversation:upsert` & `message:new`.

**Keputusan**: media diunduh hanya untuk pesan LIVE; history sync metadata saja
(hemat storage Synology). History sync best-effort. Lihat `decisions/005`.

**File `map/` dibuat/diupdate**: `modules/chat-logging.md`,
`decisions/005-history-sync-dan-media.md`, `architecture/data-flow.md` (+bagian 5),
`INDEX.md`.

**Terverifikasi**: typecheck + build OK; runtime di DB throwaway (API conversations/
messages/send + halaman /dashboard/chat 200). Bot live tidak diganggu.

**Pertanyaan**: reliabilitas history sync produksi; download media history on-demand;
ambil subject grup untuk nama percakapan.

---

## 2026-06-17 — Login pakai username (bukan email)

**Trigger**: Permintaan user — login cukup username + password.

**Yang diubah**:
- `User.email` → `User.username` (migrasi `rename_email_to_username`, RENAME COLUMN
  non-destruktif + rename unique index).
- Login route (zod + lookup), UI login (field username), seed (`ADMIN_USERNAME`,
  default "admin"), `.env`/`.env.example`, `docker-compose.yml`.
- `AUTH_SECRET` di-generate random (base64url 48 byte).
- Admin baru: username `admin`. Terverifikasi: login OK + WhatsApp tersambung.

**File `map/` diupdate**: `modules/auth-session.md`, `modules/api-routes.md`,
`architecture/stack.md`.

**Catatan**: `prisma migrate dev`/`reset` butuh interaktif/konsen di lingkungan ini
→ pakai migrasi manual (RENAME) + `migrate deploy`.

---

## 2026-06-17 — Inisialisasi project + fondasi MVP + map

**Trigger**: Build awal project WA Bot Manager dari nol (greenfield) + permintaan
dokumentasi `map/` menyeluruh.

**Yang dipelajari / dibangun**:
- Stack terkunci: Next.js 16 fullstack + custom server + Baileys v7 + Socket.IO +
  PostgreSQL/Prisma 6 + OpenWebUI (Layer 0 AI).
- **Baileys v7 wajib** (v6 gagal QR & tak bisa nomor dari LID — feedback user).
  v7 ESM-only `whatsapp-rust-bridge` gagal di `tsx` → runner diganti **esbuild
  bundle + node**. Lihat `decisions/001`.
- Session Baileys disimpan di DB (`usePostgresAuthState`), generik ikut
  `SignalDataTypeMap` (v7-ready).
- Singleton (BotManager/io/aiService/prisma) lewat `globalThis` — jembatan custom
  server ↔ Next API routes. Lihat `decisions/003`.
- MVP terverifikasi runtime: login/CRUD/proteksi + **QR realtime** (create bot →
  CONNECTING → QR → `bot:qr` 7KB) via socket client nyata.

**File `map/` yang dibuat**:
- `INDEX.md`, `architecture/{overview,stack,data-flow}.md`
- `modules/{ai-layer0,baileys-engine,realtime,auth-session,api-routes,dashboard-ui}.md`
- `decisions/{001-baileys-v7-esbuild-runner,002-prisma-6,003-singleton-globalthis,004-custom-server-socketio}.md`

**Catatan koreksi**: keputusan awal sempat memilih Baileys v6 demi "stabilitas";
dikoreksi oleh feedback user menjadi v7 + runner esbuild.

**Pertanyaan yang muncul**:
- [ ] Auto-reply AI: pasang handler `messages.upsert` → `AiService.generateReply`.
- [ ] L2 RAG (pgvector) — ada container `alvabot_postgres` (pgvector) yang bisa di-reuse?
- [ ] Batching `creds.update` bila jumlah bot bertambah.

---
