import type { Conversation, Message } from "@prisma/client";
import pino from "pino";
import { prisma } from "@/lib/db";
import { getAiService } from "@/lib/ai/ai-service";
import { resolveAiConfig } from "@/lib/ai/config";
import { buildHistory } from "@/lib/ai/memory";
import { classifyHybrid } from "@/lib/ai/classify";
import { persistClassification } from "@/lib/ai/classification-store";
import { canGreetToday, markGreeted, timeGreeting } from "@/lib/ai/greeting";
import { checkWorkingHours } from "@/lib/ai/working-hours";
import { isConversationBlocked } from "@/lib/ai/access-control";
import { retrieveContext } from "@/lib/ai/rag";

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
 *
 * Gate berurutan: arah/teks → takeover → grup-mention → AI aktif → jam kerja.
 * Salam harian dikirim sebagai pesan TERPISAH pada kontak pertama tiap hari,
 * lepas dari intent. Bot selalu menjawab — sapaan tidak lagi dibungkam.
 */
export async function generateAutoReply(
  input: AutoReplyInput,
): Promise<string[]> {
  const { conversation, message } = input;
  try {
    if (message.direction !== "INBOUND" || message.fromMe) return [];

    const text = message.text?.trim();
    if (!text) return []; // pesan media tanpa teks: lewati di wave ini

    // Agent sedang menangani manual → jangan ganggu.
    if (conversation.takenOver) return [];

    // Blacklist untuk chat 1-1: cek identifier LID & PN (lihat access-control).
    if (conversation.type === "DIRECT") {
      if (await isConversationBlocked(conversation)) {
        return []; // pesan tetap tercatat, hanya AI yang diam
      }
    }

    const bot = await prisma.bot.findUnique({
      where: { id: conversation.botId },
      include: { aiConfig: true },
    });
    if (!bot) return [];

    // Grup: hanya balas bila fitur mention aktif & bot benar-benar disebut.
    if (conversation.type === "GROUP") {
      if (!bot.groupMentionEnabled || !input.isMentioned) return [];
    }

    const config = resolveAiConfig(bot.aiConfig);
    if (!config.enabled) return [];

    // Di luar jam kerja: kirim closedMessage bila ada, jika tidak diam.
    const hours = checkWorkingHours(bot);
    if (!hours.open) {
      const closed = hours.closedMessage?.trim();
      return closed ? [closed] : [];
    }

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
