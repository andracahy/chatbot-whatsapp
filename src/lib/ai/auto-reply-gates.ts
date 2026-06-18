import type { Bot, BotAiConfig, Conversation, Message } from "@prisma/client";
import { resolveAiConfig } from "@/lib/ai/config";
import { checkWorkingHours } from "@/lib/ai/working-hours";
import { isConversationBlocked } from "@/lib/ai/access-control";

export type BotWithAiConfig = Bot & { aiConfig: BotAiConfig | null };

export interface GatePass {
  passed: true;
}
export interface GateBlock {
  passed: false;
  earlyReply: string[]; // pesan yang dikirim sebelum berhenti (bisa kosong)
}
export type GateResult = GatePass | GateBlock;

/**
 * Jalankan semua pre-flight gate untuk auto-reply. Urutan:
 *   arah/fromMe → teks kosong → takeover → blacklist (DIRECT) →
 *   grup-mention → AI aktif → jam kerja.
 *
 * Return GatePass bila semua lolos, GateBlock bila ada yang memblokir.
 * GateBlock.earlyReply berisi pesan yang masih perlu dikirim (mis. closedMessage).
 */
export async function checkAutoReplyGates(opts: {
  conversation: Conversation;
  message: Message;
  bot: BotWithAiConfig;
  isMentioned?: boolean;
}): Promise<GateResult> {
  const { conversation, message, bot, isMentioned } = opts;

  if (message.direction !== "INBOUND" || message.fromMe)
    return { passed: false, earlyReply: [] };

  const text = message.text?.trim();
  if (!text) return { passed: false, earlyReply: [] };

  if (conversation.takenOver) return { passed: false, earlyReply: [] };

  if (conversation.type === "DIRECT") {
    if (await isConversationBlocked(conversation))
      return { passed: false, earlyReply: [] };
  }

  if (conversation.type === "GROUP") {
    if (!bot.groupMentionEnabled || !isMentioned)
      return { passed: false, earlyReply: [] };
  }

  const config = resolveAiConfig(bot.aiConfig);
  if (!config.enabled) return { passed: false, earlyReply: [] };

  const hours = checkWorkingHours(bot);
  if (!hours.open) {
    const closed = hours.closedMessage?.trim();
    return { passed: false, earlyReply: closed ? [closed] : [] };
  }

  return { passed: true };
}
