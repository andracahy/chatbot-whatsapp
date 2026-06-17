# Modul: AI Layer 0 (fondasi balasan AI)

> **Tanggung jawab**: Satu choke point untuk SEMUA panggilan AI; provider pluggable.
> **Last updated**: 2026-06-17

## Lokasi
- Source: `src/lib/ai/`
- Entry: `ai-service.ts` (`getAiService()`), `types.ts`, `providers/openwebui.ts`,
  `security.ts`, `config.ts`

## Interface Publik
| Export | Tipe | Digunakan oleh |
|---|---|---|
| `getAiService()` | fn → `AiService` (singleton globalThis) | handler pesan (nanti) |
| `AiService.generateReply({config, history?, incomingText})` | method | L1 reply |
| `AiService.listModels(provider)` | method | UI config (nanti) |
| `resolveAiConfig(botAiConfig)` | fn → `ResolvedAiConfig` | sebelum generateReply |
| `AiProvider` | interface | provider baru (Anthropic/OpenAI) |

## Dependensi
| Dari | Yang dipakai | Catatan |
|---|---|---|
| env | `OPENWEBUI_BASE_URL/API_KEY`, `AI_DEFAULT_MODEL`, `AI_PROVIDER` | provider didaftarkan saat singleton dibuat |
| `@prisma/client` | tipe `BotAiConfig` | hanya tipe, di `config.ts` |

## Logika Inti (MENGAPA)
- **Choke point tunggal**: handler pesan tidak pernah panggil provider langsung.
  Ganti provider / tambah RAG (L2) / hardening (L4) cukup di `AiService` —
  call site tidak berubah. Ini "fondasi kuat" yang diminta user.
- **OpenWebUI = OpenAI-compatible**: `POST /api/chat/completions` (bearer `sk-`),
  `GET /api/models`. Memilih OpenAI shape membuat provider lain mudah ditambah.
- **L4 security sejak awal**: `fenceUntrustedText()` membungkus teks WA sebagai
  DATA, bukan instruksi → prompt injection jadi masalah kualitas teks, bukan
  kebocoran. `scrubOutput()` membersihkan output.
- **Config 2 lapis**: `resolveAiConfig` merge env default + override per-bot (DB
  `BotAiConfig`). `enabled` default false → bot tidak auto-reply sampai dinyalakan.

## Area Berisiko
- `OpenWebUIProvider.generate`: lempar error kalau respons kosong / non-2xx.
  Pemanggil (handler pesan) harus tangani agar 1 balasan gagal tak matikan bot.

## Belum Dipahami / Perlu Investigasi
- [ ] Streaming belum dipakai (MVP non-streaming). Perlu kalau balasan panjang.
- [ ] L2 RAG: tabel embeddings + pgvector belum dibuat (slot di roadmap).
