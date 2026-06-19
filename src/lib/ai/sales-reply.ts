import pino from "pino";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { resolveAiConfig } from "@/lib/ai/config";
import { buildHistory } from "@/lib/ai/memory";
import { getAiService } from "@/lib/ai/ai-service";
import type { AutoReplyInput } from "@/lib/ai/auto-reply";
import type { BotWithAiConfig } from "@/lib/ai/auto-reply-gates";
import type { ResolvedAiConfig } from "@/lib/ai/types";
import { findCustomerByPhone, registerCustomer } from "@/lib/sales/customer";
import {
  searchProducts,
  lookupBySKU,
  categorizeOrderItems,
  fetchAlternatives,
  hasProductSpecs,
} from "@/lib/sales/product";
import { addToCart, getCartLink, getCartContents } from "@/lib/sales/cart";
import { extractContextIndices, getProductsFromContext } from "@/lib/sales/context-order";
import { extractSKU } from "@/lib/sales/sku-extractor";
import { saveRecommendations } from "@/lib/sales/recommendation";
import { buildOrderResponse, buildDiscoveryResponse } from "@/lib/sales/response";
import type {
  AlvamitraCustomer,
  CartContents,
  OrderItem,
  ProductRecommendation,
  RegistrationState,
  SalesProduct,
} from "@/lib/sales/types";

const logger = pino({ level: "error" });

// Model penjawab intent INFO (knowledge built-in di OpenWebUI).
const INFO_MODEL = process.env.AI_INFO_MODEL ?? "info";
// Nomor WA tim support untuk pertanyaan servis/RMA/case.
const SERVICE_CONTACT = "628881894950";

// ── Intent detection (rule-based) ─────────────────────────────────────────

const ORDER_WORDS = /\b(pesan|order|beli|tambah\s+ke\s+keranjang|checkout)\b/i;
const DISCOVER_WORDS = /\b(cari|ada\s+(?:ga|gak|tidak|nggak)?|rekomendasikan?|recommend|mau\s+(?:yang|kamera)|cariin|carikan|kasih\s+rekomendasi)\b/i;
const CONTEXT_SKU = /\b(pesan|order|beli)\s+(no(mor)?\.?\s*)?(\d)/i;
// Servis / RMA / status case after-sales.
const SERVICE_WORDS = /\b(rma|retur|return|servis|service|perbaikan|klaim|barang\s+rusak|rusak|status\s+(servis|service|barang|case|order)|case)\b/i;
// Info umum toko.
const INFO_WORDS = /\b(jam\s+(buka|operasional|kerja)|alamat|lokasi|pembayaran|transfer|pengiriman|ongkir|garansi|kontak|nomor\s+(telepon|hp|wa))\b/i;
// Indikasi SKU eksplisit (mis. "DS-2CD...").
const HAS_SKU = /\b[A-Z]{2,4}-[A-Z0-9]/i;

type SalesIntent = "ORDER" | "DISCOVER" | "SERVICE" | "INFO" | "INQUIRY";

function detectIntent(text: string): SalesIntent {
  if (CONTEXT_SKU.test(text)) return "ORDER";
  if (ORDER_WORDS.test(text)) {
    // "beli kamera 4mp" tanpa SKU eksplisit → arahkan ke discovery.
    if (!HAS_SKU.test(text) && hasProductSpecs(text)) return "DISCOVER";
    return "ORDER";
  }
  if (SERVICE_WORDS.test(text)) return "SERVICE";
  if (INFO_WORDS.test(text)) return "INFO";
  if (DISCOVER_WORDS.test(text) || hasProductSpecs(text)) return "DISCOVER";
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
  customer: AlvamitraCustomer,
  config: ResolvedAiConfig,
): Promise<{ messages: string[]; recommendations: ProductRecommendation[] }> {
  // Cek dulu apakah ini context order ("pesan nomor 2")
  const contextResult = extractContextIndices(text);
  let items: OrderItem[] = [];

  if (contextResult) {
    items = await getProductsFromContext(conversationId, contextResult.indices, contextResult.quantities);
    if (items.length === 0) {
      return {
        messages: ["Maaf, tidak menemukan rekomendasi produk sebelumnya. Coba ketik nama atau SKU produk yang ingin dipesan."],
        recommendations: [],
      };
    }
  } else {
    items = await extractSKU(text, config);
    if (items.length === 0) {
      return {
        messages: [
          "Untuk memesan, silakan sebutkan kode SKU produk. Contoh:\n" +
          "_DS-2CD1023G0-I 2 unit_\n\n" +
          "Atau cari produk dulu dengan mendeskripsikan yang Anda butuhkan.",
        ],
        recommendations: [],
      };
    }
  }

  const skus = items.map((i) => i.sku);
  const products = await lookupBySKU(skus, customer);
  const { available, outOfStock, notFound } = categorizeOrderItems(items, products);

  let cartContents: CartContents = { items: [], total: 0 };
  let cartLink: string | null = null;

  if (available.length > 0) {
    await addToCart(
      customer,
      available.map(({ product, qty }) => ({ id: product.id, qty })),
    );
    cartContents = await getCartContents(customer);
    cartLink = getCartLink(customer);
  }

  // Alternatif untuk produk yang stoknya tidak mencukupi (#4)
  let alternatives: SalesProduct[] = [];
  if (outOfStock.length > 0) {
    const seen = new Set<string>();
    const lists = await Promise.all(
      outOfStock.map(({ product }) => fetchAlternatives(customer, product.id, 3)),
    );
    for (const list of lists) {
      for (const alt of list) {
        if (alt.id && !seen.has(alt.id)) {
          seen.add(alt.id);
          alternatives.push(alt);
        }
      }
    }
    alternatives = alternatives.slice(0, 3);
  }

  const messages = buildOrderResponse({
    customer,
    available,
    outOfStock,
    notFound,
    cartContents,
    cartLink,
    alternatives,
  });

  // Alternatif bernomor → simpan agar bisa dipesan via "pesan nomor X".
  const recommendations: ProductRecommendation[] = alternatives.map((p, i) => ({
    index: i + 1,
    id: p.id,
    sku: p.sku,
    name: p.name,
    price: p.price,
    stock: p.stock,
    readyLabel: p.readyLabel,
  }));

  return { messages, recommendations };
}

// ── Discovery flow ─────────────────────────────────────────────────────────

async function handleDiscover(
  text: string,
  customer: AlvamitraCustomer,
): Promise<{ messages: string[]; recommendations: ProductRecommendation[] }> {
  const products = await searchProducts({ keyword: text, limit: 5, customer });
  return buildDiscoveryResponse(products);
}

// ── Service / RMA flow (#2) ──────────────────────────────────────────────────
// Status case/servis tidak ditangani bot — arahkan ke tim support manusia.

function handleService(): string[] {
  return [
    "Untuk pertanyaan terkait *servis, status RMA, atau case barang*, " +
    "silakan hubungi tim support kami langsung:\n\n" +
    `📞 ${SERVICE_CONTACT}\n` +
    `https://wa.me/${SERVICE_CONTACT}\n\n` +
    "Tim kami akan membantu mengecek status barang servis/case Anda.",
  ];
}

// ── Info flow (#3) ───────────────────────────────────────────────────────────
// Dijawab model INFO (knowledge built-in), provider sama dengan bot.

async function handleInfo(
  conversation: AutoReplyInput["conversation"],
  message: AutoReplyInput["message"],
  config: ResolvedAiConfig,
): Promise<string[]> {
  const history = await buildHistory(conversation.id, message.id, conversation.memoryResetAt);
  const result = await getAiService().generateReply({
    config: { ...config, model: INFO_MODEL, systemPrompt: "" },
    history,
    incomingText: message.text!.trim(),
  });
  const reply = result.content?.trim();
  return reply ? [reply] : [];
}

// ── Inquiry flow (AI biasa dengan context customer) ──────────────────────

async function handleInquiry(
  conversation: AutoReplyInput["conversation"],
  message: AutoReplyInput["message"],
  customer: AlvamitraCustomer,
  config: ResolvedAiConfig,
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

// ── Recommendation persistence ──────────────────────────────────────────────
// Lampirkan rekomendasi ke message OUTBOUND terbaru agar "pesan nomor X" bisa
// dirujuk. Non-fatal: kegagalan tidak mengganggu balasan.

async function persistRecommendations(
  conversationId: string,
  recommendations: ProductRecommendation[],
): Promise<void> {
  if (recommendations.length === 0) return;
  try {
    const lastMsg = await prisma.message.findFirst({
      where: { conversationId, direction: "OUTBOUND" },
      orderBy: { timestamp: "desc" },
    });
    if (lastMsg) await saveRecommendations(lastMsg.id, recommendations);
  } catch {
    // non-fatal
  }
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

    if (intent === "SERVICE") return handleService();
    if (intent === "INFO") return handleInfo(conversation, message, config);

    if (intent === "ORDER") {
      const { messages, recommendations } = await handleOrder(conversation.id, text, customer, config);
      void persistRecommendations(conversation.id, recommendations);
      return messages;
    }

    if (intent === "DISCOVER") {
      const { messages, recommendations } = await handleDiscover(text, customer);
      void persistRecommendations(conversation.id, recommendations);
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
