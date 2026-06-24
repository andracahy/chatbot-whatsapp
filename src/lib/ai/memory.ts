import { prisma } from "@/lib/db";
import type { AiMessage } from "@/lib/ai/types";
import { fenceUntrustedText } from "@/lib/ai/security";

// Konteks percakapan untuk AI. Diambil dari tabel Message (sumber kebenaran),
// jadi tidak perlu store memory terpisah seperti di source.

const DEFAULT_LIMIT = 12; // ~6 giliran bolak-balik; cukup untuk konteks pendek

/**
 * Bangun riwayat percakapan (urut lama → baru) sebagai AiMessage[].
 * @param excludeMessageId pesan yang sedang diproses — dikirim terpisah sebagai
 *   incomingText (yang akan di-fence), jadi tidak boleh dobel di history.
 *
 * Keamanan (L4): pesan user di history ikut di-`fence` sebagai DATA (bukan
 * perintah), sama seperti incomingText — tutup celah prompt injection via riwayat.
 */
export async function buildHistory(
  conversationId: string,
  excludeMessageId: string,
  memoryResetAt?: Date | null,
  limit = DEFAULT_LIMIT,
): Promise<AiMessage[]> {
  const rows = await prisma.message.findMany({
    where: {
      conversationId,
      id: { not: excludeMessageId },
      text: { not: null },
      // Template sistem (closed-message dll) bukan balasan AI → jangan jadi
      // contoh "assistant" yang ditiru model. Lihat system-origin.ts.
      NOT: { metadata: { path: ["source"], equals: "system" } },
      // clear-memory non-destruktif: hanya pakai pesan setelah titik reset.
      ...(memoryResetAt ? { timestamp: { gt: memoryResetAt } } : {}),
    },
    orderBy: { timestamp: "desc" },
    take: limit,
    select: { direction: true, text: true },
  });

  return rows
    .reverse() // desc → asc (lama ke baru)
    .filter((r) => r.text && r.text.trim().length > 0)
    .map((r) => ({
      role: r.direction === "OUTBOUND" ? "assistant" : "user",
      content:
        r.direction === "OUTBOUND"
          ? (r.text as string)
          : fenceUntrustedText(r.text as string),
    }));
}
