import type { BotAiConfig } from "@prisma/client";
import type { ResolvedAiConfig } from "@/lib/ai/types";

// Resolve config AI efektif: env default + override per-bot dari DB.
// Dipanggil sebelum AiService.generateReply.
export function resolveAiConfig(
  botConfig: BotAiConfig | null,
): ResolvedAiConfig {
  const provider = botConfig?.provider || process.env.AI_PROVIDER || "openwebui";
  const model = botConfig?.model || process.env.AI_DEFAULT_MODEL || "llama3.1";
  return {
    enabled: botConfig?.enabled ?? false,
    provider,
    model,
    systemPrompt: botConfig?.systemPrompt ?? "",
    temperature: botConfig?.temperature ?? 0.7,
  };
}
