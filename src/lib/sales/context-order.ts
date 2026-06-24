import type { OrderItem } from "@/lib/sales/types";
import { getLastRecommendations } from "@/lib/sales/recommendation";

// Pola konteks: pilih dari rekomendasi by nomor.
// - Ada "nomor/no/#" + angka (mis. "mau nomor 3", "no 1 dan 3"), ATAU
// - Verb pesan + angka ("pesan 1 2 unit", "beli 2").
// TAPI: bila ada pola SKU (DS-2CD...), itu order by SKU → bukan context.
const HAS_NOMOR = /(?:nomor|no\.?|#)\s*\d/i;
const ORDER_VERB = /\b(pesan|order|beli|ambil|mau|ingin|pilih)\b/i;
const SKU_PATTERN = /\b[A-Z]{2,4}-[A-Z0-9]/i;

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
  // Ada SKU → bukan order by nomor (angka SKU jangan dianggap indeks).
  if (SKU_PATTERN.test(text)) return null;
  if (!HAS_NOMOR.test(text) && !ORDER_VERB.test(text)) return null;

  // Normalisasi kata angka
  let normalized = text.toLowerCase();
  for (const [word, num] of Object.entries(NUMBER_WORDS)) {
    normalized = normalized.replace(new RegExp(`\\b${word}\\b`, "g"), String(num));
  }

  // Qty: "sebanyak N" / "N pcs|unit|buah" → default 1. Buang frasa-nya dari teks
  // agar angka qty TIDAK ikut terbaca sebagai indeks produk (mis. "no 1 2 unit"
  // = produk 1 sebanyak 2, BUKAN produk 1 & 2).
  const quantities = new Map<number, number>();
  const pcsMatch = normalized.match(/sebanyak\s+(\d+)|(\d+)\s*(pcs|unit|buah)/);
  const globalQty = pcsMatch ? parseInt(pcsMatch[1] ?? pcsMatch[2], 10) : 1;
  const withoutQty = pcsMatch ? normalized.replace(pcsMatch[0], " ") : normalized;

  // Sisa angka = indeks produk
  const allNumbers = [...withoutQty.matchAll(/\b(\d+)\b/g)].map((m) => parseInt(m[1], 10));
  if (allNumbers.length === 0) return null;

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
  const recs = await getLastRecommendations(conversationId);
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
      stockFromMemory: rec.stock,
      readyLabelFromMemory: rec.readyLabel,
    });
  }
  return result;
}
