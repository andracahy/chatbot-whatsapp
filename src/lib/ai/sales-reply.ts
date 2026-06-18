import pino from "pino";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { resolveAiConfig } from "@/lib/ai/config";
import { buildHistory } from "@/lib/ai/memory";
import { getAiService } from "@/lib/ai/ai-service";
import type { AutoReplyInput } from "@/lib/ai/auto-reply";
import type { BotWithAiConfig } from "@/lib/ai/auto-reply-gates";
import { findCustomerByPhone, registerCustomer } from "@/lib/sales/customer";
import { searchProducts, lookupBySKU, categorizeOrderItems } from "@/lib/sales/product";
import { addToCart, getCartLink, getCartContents } from "@/lib/sales/cart";
import { extractContextIndices, getProductsFromContext } from "@/lib/sales/context-order";
import { extractSKU } from "@/lib/sales/sku-extractor";
import { saveRecommendations } from "@/lib/sales/recommendation";
import { buildOrderResponse, buildDiscoveryResponse } from "@/lib/sales/response";
import type { RegistrationState } from "@/lib/sales/types";

const logger = pino({ level: "error" });

// ── Intent detection (rule-based) ─────────────────────────────────────────

const ORDER_WORDS = /\b(pesan|order|beli|tambah\s+ke\s+keranjang|checkout)\b/i;
const DISCOVER_WORDS = /\b(cari|ada\s+(?:ga|gak|tidak|nggak)?|rekomendasikan?|recommend|mau\s+(?:yang|kamera)|cariin|carikan|kasih\s+rekomendasi)\b/i;
const CONTEXT_SKU = /\b(pesan|order|beli)\s+(no(mor)?\.?\s*)?(\d)/i;

type SalesIntent = "ORDER" | "DISCOVER" | "INQUIRY";

function detectIntent(text: string): SalesIntent {
  if (CONTEXT_SKU.test(text)) return "ORDER";
  if (ORDER_WORDS.test(text)) return "ORDER";
  if (DISCOVER_WORDS.test(text)) return "DISCOVER";
  return "INQUIRY";
}

// ── Registration state machine ─────────────────────────────────────────────

async function handleRegistration(
  conversation: AutoReplyInput["conversation"] & { salesState?: unknown },
  text: string,
  phone: string,
): Promise<string[]> {
  const state = (conversation.salesState as RegistrationState | null) ?? null;

  if (!state) {
    // Langkah pertama: minta nama
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { salesState: { step: "waiting_name" } as unknown as Prisma.InputJsonValue },
    });
    return [
      "Halo! Sebelum kami bantu proses pesanan, kami perlu mendaftarkan Anda terlebih dahulu.\n\n" +
      "Boleh kami tahu *nama lengkap* Anda?",
    ];
  }

  if (state.step === "waiting_name") {
    const name = text.trim();
    if (name.length < 2) {
      return ["Maaf, nama tidak valid. Boleh diulangi nama lengkap Anda?"];
    }
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { salesState: { step: "waiting_email", name } as unknown as Prisma.InputJsonValue },
    });
    return [`Terima kasih, *${name}*! Satu lagi — apa *alamat email* Anda?`];
  }

  if (state.step === "waiting_email") {
    const email = text.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return ["Format email tidak valid. Contoh: nama@email.com — coba lagi?"];
    }

    try {
      const lid = conversation.remoteJid.endsWith("@lid") ? conversation.remoteJid : undefined;
      const customer = await registerCustomer({
        name: state.name ?? "Customer",
        email,
        phone,
        lid,
      });
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { salesState: Prisma.DbNull },
      });
      return [
        `Selamat datang, *${customer.name}*! 🎉 Pendaftaran berhasil.\n\n` +
        `Silakan tanyakan produk yang Anda cari atau ketik kode SKU untuk memesan.`,
      ];
    } catch (err) {
      logger.error({ err }, "registrasi customer gagal");
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { salesState: Prisma.DbNull },
      });
      return ["Maaf, pendaftaran gagal saat ini. Silakan coba beberapa saat lagi."];
    }
  }

  // State tidak dikenal — reset
  await prisma.conversation.update({
    where: { id: conversation.id },
    data: { salesState: Prisma.DbNull },
  });
  return ["Terjadi kesalahan. Silakan mulai ulang dengan mengirim pesan baru."];
}

// ── Order flow ─────────────────────────────────────────────────────────────

async function handleOrder(
  conversationId: string,
  text: string,
  customer: import("@/lib/sales/types").AlvamitraCustomer,
  config: import("@/lib/ai/types").ResolvedAiConfig,
): Promise<string[]> {
  // Cek dulu apakah ini context order ("pesan nomor 2")
  const contextResult = extractContextIndices(text);
  let items: import("@/lib/sales/types").OrderItem[] = [];

  if (contextResult) {
    items = await getProductsFromContext(conversationId, contextResult.indices, contextResult.quantities);
    if (items.length === 0) {
      return ["Maaf, tidak menemukan rekomendasi produk sebelumnya. Coba ketik nama atau SKU produk yang ingin dipesan."];
    }
  } else {
    items = await extractSKU(text, config);
    if (items.length === 0) {
      return [
        "Untuk memesan, silakan sebutkan kode SKU produk. Contoh:\n" +
        "_DS-2CD1023G0-I 2 unit_\n\n" +
        "Atau cari produk dulu dengan mendeskripsikan yang Anda butuhkan.",
      ];
    }
  }

  const skus = items.map((i) => i.sku);
  const products = await lookupBySKU(skus, customer);
  const { available, outOfStock, notFound } = categorizeOrderItems(items, products);

  let cartContents = { items: [], total: 0 } as import("@/lib/sales/types").CartContents;
  let cartLink: string | null = null;

  if (available.length > 0) {
    await addToCart(
      customer,
      available.map(({ product, qty }) => ({ id: product.id, qty })),
    );
    [cartContents, cartLink] = await Promise.all([
      getCartContents(customer),
      getCartLink(customer),
    ]);
  }

  return buildOrderResponse({ customer, available, outOfStock, notFound, cartContents, cartLink });
}

// ── Discovery flow ─────────────────────────────────────────────────────────

async function handleDiscover(
  conversationId: string,
  text: string,
): Promise<{ messages: string[]; recommendationMessageId?: string }> {
  const products = await searchProducts({ keyword: text, limit: 5 });
  const { messages, recommendations } = buildDiscoveryResponse(products);

  // Simpan message outbound ke DB dulu (dilakukan di caller), lalu update metadata.
  // Return messages dan recommendations agar caller bisa simpan setelah insert.
  return { messages, recommendationMessageId: undefined };
}

// ── Inquiry flow (AI biasa dengan context customer) ──────────────────────

async function handleInquiry(
  conversation: AutoReplyInput["conversation"],
  message: AutoReplyInput["message"],
  customer: import("@/lib/sales/types").AlvamitraCustomer,
  config: import("@/lib/ai/types").ResolvedAiConfig,
): Promise<string[]> {
  const history = await buildHistory(conversation.id, message.id, conversation.memoryResetAt);
  const systemPrompt =
    `${config.systemPrompt}\n\nContext: Customer terdaftar, nama: ${customer.name}.`.trim();

  const result = await getAiService().generateReply({
    config: { ...config, systemPrompt },
    history,
    incomingText: message.text!.trim(),
  });
  const reply = result.content?.trim();
  return reply ? [reply] : [];
}

// ── Main entry ─────────────────────────────────────────────────────────────

/**
 * Handler utama untuk bot role SALES. Dipanggil dari auto-reply.ts.
 * Tidak pernah throw — kegagalan diabaikan agar pencatatan pesan tidak terganggu.
 */
export async function generateSalesReply(
  input: AutoReplyInput & { bot: BotWithAiConfig },
): Promise<string[]> {
  const { conversation, message, bot } = input;
  const text = message.text!.trim();
  const config = resolveAiConfig(bot.aiConfig);

  try {
    const phone = conversation.phoneNumber ?? null;
    const customer = await findCustomerByPhone(phone);

    // Customer tidak ditemukan
    if (!customer) {
      if (!phone) {
        // Nomor belum resolve — fallback ke AI biasa
        if (!config.enabled) return [];
        const history = await buildHistory(conversation.id, message.id, conversation.memoryResetAt);
        const result = await getAiService().generateReply({ config, history, incomingText: text });
        return result.content?.trim() ? [result.content.trim()] : [];
      }
      // Nomor ada tapi belum terdaftar → registration flow
      return handleRegistration(conversation, text, phone);
    }

    // Customer terdaftar — routing by intent
    const intent = detectIntent(text);

    if (intent === "ORDER") {
      return handleOrder(conversation.id, text, customer, config);
    }

    if (intent === "DISCOVER") {
      const { messages, recommendations } = buildDiscoveryResponse(
        await searchProducts({ keyword: text, limit: 5 }),
      );
      // Simpan rekomendasi ke message terakhir (outbound) secara async —
      // message outbound akan ada setelah caller kirim pesan ini.
      // Kita tidak bisa dapat messageId di sini sebelum dikirim, jadi simpan
      // via event terpisah. Untuk sekarang, cukup kembalikan messages.
      void (async () => {
        try {
          if (recommendations.length === 0) return;
          const lastMsg = await prisma.message.findFirst({
            where: { conversationId: conversation.id, direction: "OUTBOUND" },
            orderBy: { timestamp: "desc" },
          });
          if (lastMsg) await saveRecommendations(lastMsg.id, recommendations);
        } catch {
          // non-fatal
        }
      })();
      return messages;
    }

    // INQUIRY
    if (!config.enabled) return [];
    return handleInquiry(conversation, message, customer, config);
  } catch (err) {
    logger.error({ err, botId: conversation.botId }, "sales-reply gagal");
    return [];
  }
}
