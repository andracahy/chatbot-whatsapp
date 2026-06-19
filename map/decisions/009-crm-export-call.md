# ADR 009 — CRM Key per-user + Export-to-Call (port dari project lama)

> **Status**: Phase 1 (CRM Key + sidebar) DIIMPLEMENTASIKAN · Phase 2 (Export-to-Call) DIIMPLEMENTASIKAN
> **Tanggal**: 2026-06-19 (Phase 1 & 2 selesai)
> **Sumber**: port `C:\Workspace\BogorCCTV\chatbot` (Express+Mongo) → project ini (Next+Prisma/PG)

## Konteks
User minta sidebar profil dibuat seperti project lama: kartu **STATUS BOT** (X/Y aktif +
progress bar) + **UserMenu popover** (header identitas, chip "CRM Key · status", Profil Saya,
Logout). Chip CRM Key butuh konsep **API key CRM per-user** (terenkripsi) yang dipakai fitur
**Export-to-Call** (push percakapan WA → record CRM Call di SmartJMP untuk di-follow-up telepon).

## Phase 1 — CRM Key + Sidebar (implement sekarang)
- **DB**: `User.crmApiKey String?` (ciphertext) + `crmApiKeyUpdatedAt DateTime?`. Migrasi additive.
- **Enkripsi**: `src/lib/crypto.ts` — AES-256-GCM, key dari env `ENCRYPTION_SECRET` (base64 32 byte).
  Format `v1:<iv>:<tag>:<cipher>`. `encrypt()/decrypt()/looksEncrypted()`.
- **API**:
  - `GET /api/auth/me` → tambah `hasCrmApiKey: !!user.crmApiKey`.
  - `PUT /api/profile/crm-key` (set, body `{apiKey}`, simpan encrypted), `DELETE` (hapus).
  - (test key ke SmartJMP ditunda ke Phase 2 — butuh HTTP base SmartJMP).
- **UI sidebar** (`sidebar.tsx`): kartu STATUS BOT (fetch `/api/bots`, hitung `status==="CONNECTED"`,
  refetch 30s) + `UserMenu` popover (Radix-less, pakai pola dropdown sendiri) menggantikan
  tombol "Keluar" standalone. Chip CRM Key baca `hasCrmApiKey`.
- **UI profil** (`profile-client.tsx`): section "CRM Key" — set/hapus + status terpasang.

## Phase 2 — Export-to-Call (RENCANA, belum dibuat)
Tujuan: push percakapan WA → record **CRM Call** (tb_crm_call) SmartJMP via HTTP, auth Bearer
pakai CRM key user (fallback env `CRM_CALL_API_KEY`).

### Env baru
`ENCRYPTION_SECRET`, `SMARTJMP_API_BASE` (HTTP, mis. `https://intranet.bogorcctv.com`),
`CRM_CALL_API_KEY` (fallback), `CRM_ORGANISASI_KODE` (sudah ada di sales). Timeout opsional.

### SmartJMP endpoints (HTTP, di luar MySQL)
- `POST /master/jmp_crm/page/crm_call/api/crm_call.php` — create call (multipart + Bearer).
- `POST /master/jmp_crm/page/crm_call/tambahan/ajax_get_select_account.php` — dropdown account.
- Response PHP kadang diawali `<script>…</script>` → strip dulu sebelum `JSON.parse` (`Status==='Sukses'`).

### Service `src/lib/crm/call-export.ts`
`exportConversationToCrmCall({ botId, conversationId, messageIds?|dateFilter?, callType,
subject, callPurpose, idRelated?, userId })`:
1. Resolve token: `decrypt(user.crmApiKey)` → fallback `CRM_CALL_API_KEY` → else `MISSING_CRM_KEY` (412).
2. Ambil `Message` (by id `{in}` atau `timestamp` range), urut naik.
3. `Keterangan` = `[HH:mm] Pengirim: isi` per baris (strip emoji 4-byte agar aman utf8 MySQL;
   `[Image]`→`[Foto]`).
4. Nama/HP dari `Conversation.name`/`phoneNumber` + senderName pesan customer terakhir.
5. Resolve `Id_Related` (CRM Account): manual → cache lokal → lookup HP (MSISDN `62…`) → null.
6. Multipart: `submit_simpan, Call_Type, Call_Purpose, Call_Source=WA, Subject, Keterangan,
   Nama_Account, No_WA, Organisasi_Kode, Related_To=Account, Id_Related?` + `File_Attachment_Call[]`
   (max 10, mime jpeg/png, baca dari `MEDIA_DIR/mediaPath`).
7. POST multipart + `Authorization: Bearer <token>`; parse; sukses → `{attachedImages}`.
   `CallPurpose ∈ {Serie,Spec,Service,Tagihan,Promo,Undangan,Jalin Hubungan,Konfirmasi Pembayaran,Quotation}`.

### API routes
- `POST /api/conversations/[id]/export-crm-call` (single, body `{messageIds, callType, subject, callPurpose, idRelated?}`).
- `POST /api/crm/export-call/bulk` (body `{botId, date, callType, jids[≤50]}` — loop sequential, summary).
- `GET /api/crm/accounts?search=` (proxy dropdown).
- `POST /api/profile/crm-key/test` (validasi key via lookup murah ke SmartJMP).

### Frontend
- Halaman `/dashboard/export-call` (bulk): filter bot+tanggal+Inbound/Outbound, daftar session
  ter-centang, tombol export. Nav: grup OPERASI, ikon telepon, `pageKey=export-call`.
- Modal di Chat (single): pilih pesan → Account (search), Subject, Call Purpose, Type, preview Keterangan.
- Error `MISSING_CRM_KEY` → toast + link ke Profil.

### Catatan port (beda stack)
- Mongo `ChatLog/Conversation` → Prisma `Message/Conversation` (id cuid, `direction`/`fromMe`,
  `mediaPath` relatif `MEDIA_DIR`, `mediaMime`).
- Express routes → Next route handlers; auth pakai `getSessionUser`.
- `react-query`/`sonner`/`lucide` tidak dipakai di project ini — pakai fetch + pola UI existing
  (Select bertema, modal `modal-overlay/modal-pop`, ikon SVG inline).
- SmartJMP diakses via HTTP (BUKAN `SMARTJMP_DATABASE_URL` MySQL) — perlu `SMARTJMP_API_BASE`.

## Konsekuensi
- `ENCRYPTION_SECRET` wajib ada sebelum set CRM key (kalau kosong → endpoint set balas 500 config).
- CRM key disimpan terenkripsi; ganti `ENCRYPTION_SECRET` → key lama tak terbaca (user set ulang).
- Export-to-Call belum aktif sampai Phase 2; chip CRM Key tetap berfungsi (set/lihat status).
