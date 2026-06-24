# Modul: AI Reply (orchestrator auto-reply)

> **Tanggung jawab**: Putuskan APAKAH & APA yang dibalas bot untuk satu pesan
> masuk. Rangkai semua gate + memory + klasifikasi + RAG, lalu panggil L0.
> **Last updated**: 2026-06-18

Beda dengan [`ai-layer0.md`](ai-layer0.md): L0 = *cara* memanggil provider
(choke point). Modul ini = *kebijakan* kapan & apa yang dibalas (L1).

## Lokasi
- Source: `src/lib/ai/`
- Entry: `auto-reply.ts` → `generateAutoReply()` (orchestrator)
- Pendukung: `intent.ts`, `classify.ts`, `memory.ts`, `greeting.ts`,
  `access-control.ts`, `rate-limit.ts`, `working-hours.ts`, `classification-store.ts`
- Dipanggil dari: `lib/baileys/bot-manager.ts` → `maybeAutoReply()`

## Interface Publik
| Export | Tipe | Digunakan oleh |
|---|---|---|
| `generateAutoReply({conversation, message, isMentioned?})` | fn → `string[]` (urut; [] = diam) | bot-manager (`maybeAutoReply`) |
| `timeGreeting(now?)` | fn → `string` salam WIB | generateAutoReply (salam harian) |
| `classifyHybrid({config, text})` | fn → `Classification` | internal + audit `MessageClassification` |
| `classifyIntent(text)` | fn → `IntentResult` | classifyHybrid (rule layer) |
| `buildHistory(convId, excludeMsgId, memoryResetAt?)` | fn → `AiMessage[]` | generateAutoReply |

## Alur Gate (URUTAN PENTING — murah → mahal)
`generateAutoReply` mengeksekusi gate berurutan; return `[]` = bot diam.
Return = **daftar pesan berurutan** (bisa >1, mis. [salam, balasan]).
Urutan dipilih agar cek murah (no-DB/no-API) menyaring duluan:

1. `direction!=="INBOUND" || fromMe` → [] (**anti-loop**: jangan balas pesan sendiri/outbound)
2. teks kosong → [] (media tanpa caption dilewati di wave ini)
3. `conversation.takenOver` → [] (agent pegang manual, AI minggir)
4. DIRECT → `isConversationBlocked()` (blacklist, cek identifier LID+PN) ; terblokir → [] (pesan TETAP tercatat)
5. GROUP → balas hanya bila `groupMentionEnabled && isMentioned`
6. `resolveAiConfig.enabled===false` → [] (**default OFF per-bot**)
7. di luar jam kerja → `[closedMessage]` bila ada, kalau tidak []
8. `classifyHybrid` → set temperature & needsHuman (+ audit async)
9. **Salam harian** (`canGreetToday`): push `personalGreeting()` sbg pesan TERPISAH +
   `markGreeted`. Lepas dari intent; sekali per hari kalender WIB (kontak pertama).
   **HANYA `type==="DIRECT"`** — grup di-skip (sapaan personal jadi noise di grup).
10. `needsHuman` → set `takenOver=true` + push pesan estafet → return
11. `buildHistory` + (opsional) RAG → `generateReply` → push balasan AI

> **Perubahan 2026-06-18**: greeting TIDAK lagi membungkam sapaan berulang. Bot
> **selalu menjawab** (berapa kali pun disapa). Salam jadi bubble terpisah & harian.

## Logika Inti (MENGAPA)
- **Tidak pernah throw**: seluruh body dibungkus try/catch → return null. Kegagalan
  AI tak boleh mengganggu pencatatan pesan / mematikan bot. Error di-log saja.
- **Anti-loop berlapis**: orchestrator filter INBOUND+!fromMe; bot-manager juga
  hanya proses `type==="notify"` (bukan replay history) + `allowAutoReply`
  (rate-limit in-memory per `botId:jid`) SEBELUM panggil orchestrator (hemat biaya).
- **`needsHuman` itu PERSISTEN**: set `takenOver=true` di DB → AI diam untuk SEMUA
  pesan berikutnya sampai operator melepas takeover manual. Bukan jeda sesaat.
- **classifyHybrid hemat**: rule-based dulu (gratis). Hanya panggil AI bila
  `AI_CLASSIFY_ENABLED=true` DAN confidence rule < threshold (0.75). Keyword kuat
  (TECHNICAL/GREETING, conf 0.85) → skip AI, tak nambah latency. Klasifikasi cuma
  menyetel **temperature** + needsHuman, TIDAK mengubah isi balasan.
- **`needsHuman` rule = sinyal keras**: di-OR dengan hasil AI (rule menang bila true).
- **Memory dari tabel `Message`**, bukan store terpisah — Message = sumber kebenaran.
  `excludeMessageId` cegah pesan yang sedang diproses dobel (ia dikirim terpisah
  sebagai `incomingText` yang di-fence). `memoryResetAt` = clear-memory non-destruktif.
- **RAG opsional & non-invasif**: hanya inject ke `systemPrompt` bila
  `AI_RAG_ENABLED=true`; selebihnya prompt apa adanya.

## Area Berisiko
- `generateAutoReply` gate #9: menulis `takenOver=true`. Salah klasifikasi
  needsHuman → bot mendadak bisu permanen. Awasi kualitas `classifyHybrid`.
- `buildHistory`: pesan user di history **kini di-fence** (`fenceUntrustedText`),
  sama seperti `incomingText` — celah prompt-injection via riwayat ditutup (L4).
- `rate-limit.ts`: state in-memory per proses. Custom-server & Next API = instance
  modul terpisah ([decisions/003]) — rate-limit hanya berlaku di proses yang
  menjalankan bot (custom server), itu memang yang dimaksud.

## Gotchas
- **Tidak balas + log BERSIH (tanpa error)** → AI tak pernah dipanggil; sebuah gate
  return null (gate tidak throw). Provider/env BUKAN tersangka. Telusuri gate hulu.
- **Tersangka #1: `BotAiConfig.enabled=false` di DB** meski toggle modal tampak ON.
  Toggle = state form; baru tersimpan setelah klik **Simpan** (PATCH upsert aiConfig).
  Verifikasi cepat: `SELECT c.enabled FROM "BotAiConfig" c JOIN "Bot" b ON c."botId"=b.id`
  (docker `wabot-pg`, port 5433). Terbukti 2026-06-18: semua "hai"/"iyaa" didiamkan
  karena enabled=false walau toggle ON (belum di-Simpan).
- Gate hulu lain bila enabled=true: `takenOver`, blacklist (DIRECT), jam kerja.
  (Greeting-gate TIDAK lagi membungkam — sejak 2026-06-18 bot selalu menjawab.)
- Config auto-reply gagal (405 / model invalid) → ADA error log → lihat
  [`ai-layer0.md`](ai-layer0.md) (gotcha env). Beda dari kasus "log bersih" di atas.

## Belum Dipahami / Perlu Investigasi
- [ ] Media tanpa teks dilewati total (gate #2) — vision/multimodal belum ada.
- [x] Fencing menyeluruh untuk history — selesai 2026-06-18 (L4).
- [ ] Threshold/akurasi `classifyHybrid` saat `AI_CLASSIFY_ENABLED` belum diuji nyata.
