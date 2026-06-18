import { prisma } from "@/lib/db";
import type { Classification } from "@/lib/ai/classify";

// Audit klasifikasi (non-kritis) — fire-and-forget, tidak pernah throw.
export async function persistClassification(args: {
  botId: string;
  conversationId: string;
  messageId: string;
  result: Classification;
}): Promise<void> {
  const { botId, conversationId, messageId, result } = args;
  await prisma.messageClassification
    .upsert({
      where: { messageId },
      create: {
        botId,
        conversationId,
        messageId,
        intent: result.intent,
        confidence: result.confidence,
        needsHuman: result.needsHuman,
        source: result.source,
        model: result.model ?? null,
        latencyMs: result.latencyMs,
      },
      update: {
        intent: result.intent,
        confidence: result.confidence,
        source: result.source,
        latencyMs: result.latencyMs,
      },
    })
    .catch(() => undefined);
}
