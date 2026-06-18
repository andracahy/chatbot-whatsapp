# Modul: AI Layer 0 (fondasi balasan AI)

> **Tanggung jawab**: Satu choke point untuk SEMUA panggilan AI; provider pluggable.
> **Last updated**: 2026-06-18

## ⚠️ Gotcha config (penyebab umum auto-reply gagal)
- **`OPENWEBUI_BASE_URL` = HOST SAJA**, tanpa `/api`. Provider sudah menambah
  `/api/chat/completions`. Kalau env diisi `https://host/api`, jadi
  `/api/api/...` → **HTTP 405 Method Not Allowed** (error "Semua provider AI gagal").
- **Model harus id yang valid persis.** Di `gpt.alvamitra.com`, chat pakai varian
  **`glm-4.7:cloud`** — `glm-4.7` polos → 400 "Model not found". Cek id via
  `GET {host}/api/models`. Default ada di `AI_DEFAULT_MODEL`; override per-bot di
  `BotAiConfig.model` (kosongkan untuk pakai default). Model `:cloud` lama bisa
  di-*retire* (mis. glm-4.6) → 400 dengan pesan retired.

## Lokasi
- Source: `src/lib/ai/`
- Entry: `ai-service.ts` (`getAiService()`), `types.ts`, `providers/openwebui.ts`,
  `security.ts`, `config.ts`
- L3 audit: `tools.ts` (`AI_TOOLS`, `logAiAction`)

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

## L3 — AI Tools & Audit (`tools.ts`)
Layer pragmatis antara L0 (provider) dan UI: aksi AI didaftarkan dengan predikat
RBAC + setiap pemicu dicatat ke tabel `AiActionLog`.

| Export | Tipe | Dipakai oleh |
|---|---|---|
| `AI_TOOLS` | `Record<string, AiTool>` | route scoring/insights |
| `logAiAction({action, actorType, actorId, subjectId, meta})` | fn → void | scoring, scheduler, route |

`AiTool.requires(user)` = predikat boolean — true bila user boleh trigger aksi.
`logAiAction` swallow error (`.catch(() => undefined)`) agar audit tak menggagalkan
aksi utama.

Tool yang terdaftar: `score` (semua user), `score.batch` (admin), `insights.run` (admin).

Fondasi untuk naik ke MCP/tool-calling penuh tanpa ubah call site.

## Area Berisiko
- `OpenWebUIProvider.generate`: lempar error kalau respons kosong / non-2xx.
  Pemanggil (handler pesan) harus tangani agar 1 balasan gagal tak matikan bot.

## Belum Dipahami / Perlu Investigasi
- [ ] Streaming belum dipakai (MVP non-streaming). Perlu kalau balasan panjang.
- [ ] L2 RAG: tabel embeddings + pgvector belum dibuat (slot di roadmap).
