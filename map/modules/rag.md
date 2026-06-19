# Modul: RAG L2 (knowledge base)

> **Tanggung jawab**: Ingest dokumen → embedding, lalu retrieve konteks relevan
> untuk di-inject ke system prompt auto-reply. Gated `AI_RAG_ENABLED`.
> **Last updated**: 2026-06-18

## Lokasi
- Source: `src/lib/ai/rag.ts`. Model: `KnowledgeChunk`.
- Ingest: `POST /api/knowledge` (admin). Retrieve: `auto-reply.ts` (sebelum generateReply).
- Embedding lewat L0: `AiService.embed` → `provider.embed`. Lihat `ai-layer0.md`.
- ⚠️ **UI knowledge dihapus dari halaman Pengaturan (2026-06-19)**. Backend (`/api/knowledge`,
  ingest/retrieve) tetap utuh & gated; saat ini hanya tak ada form di dashboard. Bila perlu
  kelola chunk lagi, pasang ulang UI atau pakai API langsung.

## Interface Publik
| Export | Tipe | Dipakai oleh |
|---|---|---|
| `ingestDocument(botId\|null, source, text)` | fn → count chunk | `/api/knowledge` |
| `retrieveContext(botId, query)` | fn → string (atau "") | auto-reply (gated) |
| `chunkText(text)` | fn → string[] | ingest |

## Logika Inti (MENGAPA)
- **Embedding disimpan sebagai `Json` + cosine dihitung di JS — BUKAN pgvector.**
  Alasan: di skala 50–500 chunk, cosine JS cukup cepat (<100ms) & sederhana; pgvector
  butuh extension + index ivfflat (over-engineering). Container pgvector existing di
  port 5432 adalah **milik bot lain** dan tak diganggu (lihat memory project +
  `decisions/`). Jalur migrasi: bila KB >10k chunk, pindah ke kolom vector + index.
- **Non-invasif & gated**: retrieve hanya jalan bila `AI_RAG_ENABLED=true`; hasil
  hanya **ditambahkan ke `systemPrompt`**, tak mengubah pipeline lain. RAG mati →
  prompt apa adanya (degrade graceful).
- **Scope bot + global**: chunk dengan `botId=null` = knowledge global (semua bot);
  retrieve query `OR [botId, botId=null]`.
- **Top-K=4 + filter skor**: hanya 4 chunk paling relevan masuk prompt (token budget);
  skor ≤ 0 dibuang (orthogonal/irrelevant). Tiap chunk diberi sitiran `[n] (source)`.

## Area Berisiko
- Embed gagal saat ingest → `POST /knowledge` balas 502; saat retrieve → return ""
  (reply tetap jalan tanpa konteks).
- Chunk batas ~800 char di boundary paragraf bisa memotong kalimat (bukan boundary sempurna).

## Gotchas
- `embedding` disimpan `Json` → cast `as number[]` saat retrieve; cosine valid hanya
  bila panjang vektor sama (ada guard).
- `GET /knowledge` sengaja TIDAK kembalikan field embedding (hemat payload).

## Belum Dipahami / Perlu Investigasi
- [ ] Kualitas retrieval & relevansi top-K belum diuji dengan KB nyata.
