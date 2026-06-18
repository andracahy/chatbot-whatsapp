import pino from "pino";
import { prisma } from "@/lib/db";
import { getAiService } from "@/lib/ai/ai-service";

// Layer 2 — Retrieval (RAG). Skala kecil: embedding disimpan sebagai Json dan
// kemiripan kosinus dihitung di aplikasi (tanpa pgvector). Bila knowledge base
// tumbuh besar, migrasikan kolom embedding ke pgvector + index ivfflat.

const PROVIDER = process.env.AI_PROVIDER || "openwebui";
const CHUNK_SIZE = 800; // karakter per potongan
const TOP_K = 4;

const logger = pino({ level: "error" });

/** Pecah teks panjang jadi potongan ~CHUNK_SIZE pada batas paragraf. */
export function chunkText(text: string): string[] {
  const clean = text.trim();
  if (clean.length <= CHUNK_SIZE) return clean ? [clean] : [];
  const paras = clean.split(/\n{2,}/);
  const chunks: string[] = [];
  let buf = "";
  for (const p of paras) {
    if ((buf + "\n\n" + p).length > CHUNK_SIZE && buf) {
      chunks.push(buf.trim());
      buf = p;
    } else {
      buf = buf ? `${buf}\n\n${p}` : p;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks;
}

/** Simpan dokumen ke knowledge base bot (atau global bila botId null). */
export async function ingestDocument(
  botId: string | null,
  source: string,
  text: string,
): Promise<number> {
  const chunks = chunkText(text);
  if (chunks.length === 0) return 0;

  const embeddings = await getAiService().embed(PROVIDER, chunks);
  await prisma.knowledgeChunk.createMany({
    data: chunks.map((content, i) => ({
      botId,
      source,
      content,
      embedding: embeddings[i] ?? [],
    })),
  });
  return chunks.length;
}

/** Ambil konteks relevan untuk query. Return blok teks siap-inject atau "". */
export async function retrieveContext(
  botId: string,
  query: string,
): Promise<string> {
  try {
    const rows = await prisma.knowledgeChunk.findMany({
      where: { OR: [{ botId }, { botId: null }] },
      select: { source: true, content: true, embedding: true },
    });
    if (rows.length === 0) return "";

    const [queryVec] = await getAiService().embed(PROVIDER, [query]);
    if (!queryVec?.length) return "";

    const ranked = rows
      .map((r) => ({
        source: r.source,
        content: r.content,
        score: cosine(queryVec, r.embedding as number[]),
      }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, TOP_K);

    if (ranked.length === 0) return "";
    return ranked
      .map((r, i) => `[${i + 1}] (${r.source})\n${r.content}`)
      .join("\n\n");
  } catch (err) {
    logger.error({ err, botId }, "retrieve RAG gagal");
    return ""; // degrade: tanpa konteks, tetap balas
  }
}

function cosine(a: number[], b: number[]): number {
  if (!a?.length || !b?.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}
