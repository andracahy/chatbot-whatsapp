import pino from "pino";
import { resolveAiConfig } from "@/lib/ai/config";
import { buildHistory } from "@/lib/ai/memory";
import { getAiService } from "@/lib/ai/ai-service";
import type { AutoReplyInput } from "@/lib/ai/auto-reply";
import type { BotWithAiConfig } from "@/lib/ai/auto-reply-gates";

const logger = pino({ level: "error" });

const SUPPORT_MODEL = process.env.AI_SUPPORT_MODEL ?? "technical-support-alvamitra";

/**
 * Handler untuk bot role SUPPORT. Langsung forward ke model technical-support-alvamitra
 * tanpa modifikasi system prompt — prompt sudah built-in di model.
 */
export async function generateSupportReply(
  input: AutoReplyInput & { bot: BotWithAiConfig },
): Promise<string[]> {
  const { conversation, message, bot } = input;
  try {
    const config = resolveAiConfig(bot.aiConfig);
    const history = await buildHistory(conversation.id, message.id, conversation.memoryResetAt);

    const result = await getAiService().generateReply({
      config: { ...config, model: SUPPORT_MODEL, systemPrompt: "" },
      history,
      incomingText: message.text!.trim(),
    });

    const reply = result.content?.trim();
    return reply ? [reply] : [];
  } catch (err) {
    logger.error({ err, botId: conversation.botId }, "support-reply gagal");
    return [];
  }
}
