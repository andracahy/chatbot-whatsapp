import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { OrderItem, ProductRecommendation } from "@/lib/sales/types";

// Pola konteks: "pesan nomor 2", "no 1 dan 3", "nomor 2 sebanyak 5 pcs"
const CONTEXT_TRIGGER =
  /\b(pesan|order|beli)\s+(no(mor)?\.?\s*)?(\d[\d,\s]*)/i;

const NUMBER_WORDS: Record<string, number> = {
  satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5,
  enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10,
};

/**
 * Deteksi dan ekstrak pola "pesan nomor 2 dan 3 sebanyak 5 pcs".
 * Return null bila tidak ada pola konteks.
 */
export function extractContextIndices(text: string): {
  indices: number[];
  quantities: Map<number, number>;
} | null {
  if (!CONTEXT_TRIGGER.test(text)) return null;

  // Normalisasi kata angka
  let normalized = text.toLowerCase();
  for (const [word, num] of Object.entries(NUMBER_WORDS)) {
    normalized = normalized.replace(new RegExp(`\\b${word}\\b`, "g"), String(num));
  }

  // Ekstrak angka yang disebut setelah trigger
  const allNumbers = [...normalized.matchAll(/\b(\d+)\b/g)].map((m) => parseInt(m[1], 10));
  if (allNumbers.length === 0) return null;

  // Pisahkan: angka awal = nomor produk, "sebanyak N" / "N pcs" = qty
  const quantities = new Map<number, number>();
  const pcsMatch = normalized.match(/sebanyak\s+(\d+)|(\d+)\s*(pcs|unit|buah)/);
  const globalQty = pcsMatch ? parseInt(pcsMatch[1] ?? pcsMatch[2], 10) : 1;

  // Semua angka sebelum keyword qty = indeks produk
  const indices: number[] = [];
  for (const n of allNumbers) {
    if (n >= 1 && n <= 20 && !indices.includes(n)) {
      indices.push(n);
      quantities.set(n, globalQty);
    }
  }

  return indices.length > 0 ? { indices, quantities } : null;
}

/**
 * Ambil produk dari rekomendasi percakapan terakhir by index.
 * Return OrderItem[] kosong bila tidak ada rekomendasi.
 */
export async function getProductsFromContext(
  conversationId: string,
  indices: number[],
  quantities: Map<number, number>,
): Promise<OrderItem[]> {
  // Cari message terakhir yang punya metadata.productRecommendations
  const msg = await prisma.message.findFirst({
    where: {
      conversationId,
      metadata: { not: Prisma.AnyNull },
    },
    orderBy: { timestamp: "desc" },
  });

  if (!msg?.metadata) return [];

  const meta = msg.metadata as { productRecommendations?: ProductRecommendation[] };
  const recs = meta.productRecommendations ?? [];
  if (recs.length === 0) return [];

  const result: OrderItem[] = [];
  for (const idx of indices) {
    const rec = recs.find((r) => r.index === idx);
    if (!rec) continue;
    result.push({
      sku: rec.sku,
      qty: quantities.get(idx) ?? 1,
      id: rec.id,
      nameFromMemory: rec.name,
      priceFromMemory: rec.price,
      readyLabelFromMemory: rec.readyLabel,
    });
  }
  return result;
}
