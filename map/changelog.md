# Map Changelog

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
