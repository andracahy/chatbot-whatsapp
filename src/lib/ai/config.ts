import type { BotAiConfig } from "@prisma/client";
import type { ResolvedAiConfig } from "@/lib/ai/types";

// Resolve config AI efektif: env default + override per-bot dari DB.
// Dipanggil sebelum AiService.generateReply.
export function resolveAiConfig(
  botConfig: BotAiConfig | null,
): ResolvedAiConfig {
  const provider = botConfig?.provider || process.env.AI_PROVIDER || "openwebui";
  const model = botConfig?.model || process.env.AI_DEFAULT_MODEL || "llama3.1";
  // Fallback chain dari env, mis. AI_FALLBACK_PROVIDERS="anthropic,openai".
  const fallbackProviders = (process.env.AI_FALLBACK_PROVIDERS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && s !== provider);
  return {
    enabled: botConfig?.enabled ?? false,
    provider,
    fallbackProviders,
    model,
    systemPrompt: botConfig?.systemPrompt ?? "",
    // Temperature tak lagi per-bot: auto-reply override per intent (lib/ai/intent.ts);
    // support/admin pakai default tetap ini.
    temperature: 0.7,
  };
}
