import type { Conversation, Message } from "@prisma/client";
import pino from "pino";
import { prisma } from "@/lib/db";
import { getAiService } from "@/lib/ai/ai-service";
import { resolveAiConfig } from "@/lib/ai/config";
import { buildHistory } from "@/lib/ai/memory";
import { classifyHybrid } from "@/lib/ai/classify";
import { persistClassification } from "@/lib/ai/classification-store";
import { canGreetToday, markGreeted, timeGreeting } from "@/lib/ai/greeting";
import { retrieveContext } from "@/lib/ai/rag";
import { checkAutoReplyGates } from "@/lib/ai/auto-reply-gates";
import { generateSalesReply } from "@/lib/ai/sales-reply";
import { generateSupportReply } from "@/lib/ai/support-reply";
import { generateAdminReply } from "@/lib/ai/admin-reply";

const logger = pino({ level: "error" });

export interface AutoReplyInput {
  conversation: Conversation;
  message: Message; // pesan yang baru saja tersimpan
  /** Grup: apakah bot di-@mention (dihitung di bot-manager dari proto). */
  isMentioned?: boolean;
}

/**
 * Tentukan balasan AI untuk satu pesan masuk. Return daftar pesan yang akan
 * dikirim BERURUTAN (mis. [salam harian, balasan AI]) — array kosong = bot diam.
 * Tidak pernah throw — kegagalan AI tidak boleh mengganggu pencatatan pesan.
 */
export async function generateAutoReply(
  input: AutoReplyInput,
): Promise<string[]> {
  const { conversation, message } = input;
  try {
    const bot = await prisma.bot.findUnique({
      where: { id: conversation.botId },
      include: { aiConfig: true },
    });
    if (!bot) return [];

    const gate = await checkAutoReplyGates({
      conversation,
      message,
      bot,
      isMentioned: input.isMentioned,
    });
    if (!gate.passed) return gate.earlyReply;

    // Bot role SALES: delegasi ke handler khusus (customer check + registration + cart).
    if (bot.role === "SALES") {
      return generateSalesReply({ conversation, message, bot, isMentioned: input.isMentioned });
    }

    // Bot role SUPPORT: langsung ke model technical-support-alvamitra (prompt built-in).
    if (bot.role === "SUPPORT") {
      return generateSupportReply({ conversation, message, bot, isMentioned: input.isMentioned });
    }

    // Bot role ADMIN: langsung ke model admin-bogor-cctv (prompt built-in).
    if (bot.role === "ADMIN") {
      return generateAdminReply({ conversation, message, bot, isMentioned: input.isMentioned });
    }

    const config = resolveAiConfig(bot.aiConfig);
    const text = message.text!.trim(); // gates sudah memastikan text ada

    const cls = await classifyHybrid({ config, text });
    void persistClassification({
      botId: conversation.botId,
      conversationId: conversation.id,
      messageId: message.id,
      result: cls,
    });

    // Salam harian: pesan terpisah, sekali per hari, pada kontak pertama
    // (apa pun intent-nya). Tidak menggantikan balasan — keduanya dikirim.
    const messages: string[] = [];
    if (canGreetToday(conversation.lastGreetedAt)) {
      messages.push(timeGreeting());
      void markGreeted(conversation.id);
    }

    // Human-in-the-loop: user minta manusia → jeda AI & serahkan ke agent.
    if (cls.needsHuman) {
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { takenOver: true },
      });
      messages.push("Baik, saya teruskan ke tim kami. Mohon tunggu sebentar ya 🙏");
      return messages;
    }

    const history = await buildHistory(
      conversation.id,
      message.id,
      conversation.memoryResetAt,
    );

    // RAG L2 (opsional): sisipkan pengetahuan relevan ke system prompt.
    let systemPrompt = config.systemPrompt;
    if (process.env.AI_RAG_ENABLED === "true") {
      const context = await retrieveContext(conversation.botId, text);
      if (context) {
        systemPrompt = `${systemPrompt}\n\nGunakan informasi berikut bila relevan (sebutkan sumber [n] bila dipakai):\n${context}`;
      }
    }

    const result = await getAiService().generateReply({
      config: { ...config, temperature: cls.temperature, systemPrompt },
      history,
      incomingText: text,
    });
    const reply = result.content?.trim();
    if (reply) messages.push(reply);
    return messages;
  } catch (err) {
    logger.error({ err, botId: conversation.botId }, "auto-reply gagal");
    return [];
  }
}
