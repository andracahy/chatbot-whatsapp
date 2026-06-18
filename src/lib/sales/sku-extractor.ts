import { getAiService } from "@/lib/ai/ai-service";
import type { ResolvedAiConfig } from "@/lib/ai/types";
import type { OrderItem } from "@/lib/sales/types";

// Pola SKU: 2-4 huruf kapital, dash, lalu kode produk
const SKU_REGEX = /\b([A-Z]{2,4})-([A-Z0-9\-/()_]{3,25})\b/g;

interface AiSkuResult {
  items: Array<{ sku: string; qty: number; confidence: number }>;
}

function extractByRegex(text: string): OrderItem[] {
  const upper = text.toUpperCase();
  const matches = [...upper.matchAll(SKU_REGEX)];
  if (matches.length === 0) return [];

  // Coba deteksi qty setelah SKU: "DS-2CD1023 2 unit", "DS-2CD1023 x2"
  return matches.map((m) => {
    const sku = m[0];
    const after = upper.slice(m.index! + sku.length, m.index! + sku.length + 20);
    const qtyMatch = after.match(/\s*[xX×]?\s*(\d{1,3})\s*(unit|pcs|buah)?/);
    const qty = qtyMatch ? parseInt(qtyMatch[1], 10) : 1;
    return { sku, qty };
  });
}

/**
 * Ekstrak SKU + qty dari teks. Coba AI dulu (confidence ≥ 60%), fallback regex.
 */
export async function extractSKU(
  text: string,
  config: ResolvedAiConfig,
): Promise<OrderItem[]> {
  // Coba AI
  try {
    const result = await getAiService().generateReply({
      config: { ...config, temperature: 0.1 },
      history: [],
      incomingText: `Ekstrak SKU produk dan qty dari pesan berikut. Jawab JSON saja tanpa penjelasan.
Format: {"items":[{"sku":"DS-2CD1023G0-I","qty":2,"confidence":0.9}]}
Jika tidak ada SKU, jawab {"items":[]}

Pesan: "${text}"`,
    });

    const raw = result.content?.trim() ?? "";
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as AiSkuResult;
      const highConf = parsed.items.filter((i) => i.confidence >= 0.6);
      if (highConf.length > 0) {
        return highConf.map((i) => ({ sku: i.sku.toUpperCase(), qty: i.qty }));
      }
    }
  } catch {
    // fallthrough ke regex
  }

  return extractByRegex(text);
}
