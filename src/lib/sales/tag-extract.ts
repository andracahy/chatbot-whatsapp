import { getAiService } from "@/lib/ai/ai-service";
import { extractSearchTags } from "@/lib/sales/product";
import type { ResolvedAiConfig } from "@/lib/ai/types";

// Model knowledge built-in yang mengubah kebutuhan customer → tag pencarian.
// Tidak perlu prompt: kirim pesan apa adanya, model balas JSON
// { tags, confidence, reasoning } (kadang + catatan teks setelah JSON).
const TAG_MODEL = process.env.AI_TAG_MODEL ?? "tag-extraction";

export interface SearchCriteria {
  tags: string[];
  reasoning: string;
}

interface TagModelJson {
  tags?: unknown;
  confidence?: unknown;
  reasoning?: unknown;
}

// Ambil blok JSON pertama dari teks. JSON tag-extraction flat (tanpa nested
// object), jadi { pertama … } terakhir aman walau ada catatan setelahnya.
function parseTagJson(content: string): TagModelJson | null {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(content.slice(start, end + 1)) as TagModelJson;
  } catch {
    return null;
  }
}

/**
 * Ubah kalimat kebutuhan customer → tag pencarian produk + alasan singkat via
 * model "tag-extraction". Fallback ke ekstraksi rule-based bila gagal/timeout/
 * parse error/tag kosong/confidence rendah. Tidak pernah throw.
 */
export async function extractSearchCriteria(
  needText: string,
  config: ResolvedAiConfig,
): Promise<SearchCriteria> {
  try {
    const result = await getAiService().generateReply({
      // systemPrompt " " (bukan kosong) agar TIDAK jatuh ke DEFAULT_SYSTEM_PROMPT
      // generik — model tag-extraction pakai knowledge built-in-nya sendiri.
      config: { ...config, model: TAG_MODEL, systemPrompt: " ", temperature: 0 },
      history: [],
      incomingText: needText,
    });
    const json = parseTagJson(result.content ?? "");
    const tags = Array.isArray(json?.tags)
      ? json.tags.map((t) => String(t).toLowerCase().trim()).filter(Boolean)
      : [];
    const confidence = typeof json?.confidence === "number" ? json.confidence : 100;
    const reasoning = typeof json?.reasoning === "string" ? json.reasoning : "";
    if (tags.length > 0 && confidence >= 40) {
      return { tags: tags.slice(0, 5), reasoning };
    }
  } catch {
    // fallthrough ke rule-based
  }
  return { tags: extractSearchTags(needText), reasoning: "" };
}
