import pino from "pino";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { resolveAiConfig } from "@/lib/ai/config";
import { buildHistory } from "@/lib/ai/memory";
import { getAiService } from "@/lib/ai/ai-service";
import type { AutoReplyInput, AutoReplyMessage } from "@/lib/ai/auto-reply";
import type { BotWithAiConfig } from "@/lib/ai/auto-reply-gates";
import type { ResolvedAiConfig } from "@/lib/ai/types";
import { findCustomerByPhone, registerCustomer, RegisterError } from "@/lib/sales/customer";
import {
  searchProducts,
  lookupBySKU,
  categorizeOrderItems,
  fetchAlternatives,
  hasProductSpecs,
} from "@/lib/sales/product";
import { extractSearchCriteria } from "@/lib/sales/tag-extract";
import { addToCart, getCartLink, getCartContents } from "@/lib/sales/cart";
import { extractContextIndices, getProductsFromContext } from "@/lib/sales/context-order";
import { extractSKU } from "@/lib/sales/sku-extractor";
import { saveRecommendations, getLastRecommendations } from "@/lib/sales/recommendation";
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
// Halaman login yang ditampilkan ke customer setelah registrasi.
const LOGIN_URL = process.env.ALVAMITRA_LOGIN_URL ?? "https://alvamitra.com";

// Bungkus daftar teks → AutoReplyMessage biasa (bukan template sistem).
const plain = (texts: string[]): AutoReplyMessage[] =>
  texts.map((text) => ({ text }));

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
// Kebutuhan/use-case (Indonesia) → discovery walau tanpa kata "cari".
const NEED_WORDS = /\b(butuh|perlu|kebutuhan|keperluan|nyari|pengen|pengin|rekomendasi|saran|cocok)\b/i;
const USE_CASE = /\b(untuk|buat)\s+(rumah|toko|ruko|kantor|gudang|pabrik|parkir(an)?|halaman|teras|kos|warehouse|outdoor|indoor)\b/i;

// Pilih dari rekomendasi by nomor: "nomor 3", "mau nomor 3", "pesan 1", "beli 2".
const SELECT_NUMBER = /(?:nomor|no\.?|#)\s*\d|\b(pesan|order|beli|ambil|mau|ingin|pilih)\s+\d/i;

type SalesIntent = "ORDER" | "DISCOVER" | "SERVICE" | "INFO" | "INQUIRY";

function detectIntent(text: string): SalesIntent {
  // Pemilihan nomor dari daftar rekomendasi → order (walau tanpa kata "pesan").
  if (SELECT_NUMBER.test(text) || CONTEXT_SKU.test(text)) return "ORDER";
  if (ORDER_WORDS.test(text)) {
    // "beli kamera 4mp" tanpa SKU eksplisit → arahkan ke discovery.
    if (!HAS_SKU.test(text) && hasProductSpecs(text)) return "DISCOVER";
    return "ORDER";
  }
  if (SERVICE_WORDS.test(text)) return "SERVICE";
  if (INFO_WORDS.test(text)) return "INFO";
  // Kebutuhan/use-case/spesifikasi → discovery (cari produk), bukan AI generik.
  if (
    DISCOVER_WORDS.test(text) ||
    NEED_WORDS.test(text) ||
    USE_CASE.test(text) ||
    hasProductSpecs(text)
  )
    return "DISCOVER";
  return "INQUIRY";
}

// ── Registration state machine ─────────────────────────────────────────────

// Simpan/hapus state registrasi di Conversation.salesState.
async function setSalesState(
  conversationId: string,
  state: RegistrationState | null,
): Promise<void> {
  await prisma.conversation.update({
    where: { id: conversationId },
    data: {
      salesState:
        state === null
          ? Prisma.DbNull
          : (state as unknown as Prisma.InputJsonValue),
    },
  });
}

// Normalisasi username agar SAMA dengan formatUsername() di register_n8n.php
// (lowercase, hanya huruf/angka/underscore) → yang divalidasi = yang dikirim.
function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, "").replace(/[^a-z0-9_]/g, "");
}

// Daftar ke Alvamitra (butuh name+email+username). Sukses → reset state + data
// login. Gagal → kembalikan ke step field yang bentrok (email/username).
async function attemptRegister(
  conversation: AutoReplyInput["conversation"],
  phone: string,
  state: RegistrationState,
): Promise<AutoReplyMessage[]> {
  const name = state.name ?? "Customer";
  const email = state.email ?? "";
  const username = state.username ?? "";
  try {
    const lid = conversation.remoteJid.endsWith("@lid") ? conversation.remoteJid : undefined;
    const { customer, defaultPassword } = await registerCustomer({
      name,
      email,
      username,
      phone,
      lid,
    });
    await setSalesState(conversation.id, null);
    // Pesan data login berisi password → tandai system agar TIDAK masuk memory AI.
    const loginMsg =
      `Pendaftaran berhasil! 🎉 Berikut data login Anda 😊\n\n` +
      `👤 Username: ${customer.username}\n` +
      `🔑 Password: ${defaultPassword}\n\n` +
      `Anda bisa ganti password & login di ${LOGIN_URL}\n\n` +
      `Ada lagi yang bisa saya bantu?`;
    return [{ text: loginMsg, system: true }];
  } catch (err) {
    logger.error({ err }, "registrasi customer gagal");
    if (err instanceof RegisterError && err.reason === "email_taken") {
      // Balik ke waiting_email, username dipertahankan.
      await setSalesState(conversation.id, {
        step: "waiting_email",
        name: state.name,
        username: state.username,
      });
      return plain([
        "Email tersebut sudah terdaftar. Mohon kirim *email lain* untuk melanjutkan 🙏",
      ]);
    }
    if (err instanceof RegisterError && err.reason === "username_taken") {
      // Tetap di waiting_username, email dipertahankan.
      await setSalesState(conversation.id, {
        step: "waiting_username",
        name: state.name,
        email: state.email,
      });
      return plain(["Maaf, username tersebut sudah dipakai. Coba *username lain* ya 🙏"]);
    }
    // Gagal lain → tetap di waiting_username agar bisa dicoba lagi.
    await setSalesState(conversation.id, {
      step: "waiting_username",
      name: state.name,
      email: state.email,
    });
    return plain([
      "Maaf, pendaftaran gagal sesaat. Mohon coba kirim *username* Anda lagi.",
    ]);
  }
}

async function handleRegistration(
  conversation: AutoReplyInput["conversation"] & { salesState?: unknown },
  text: string,
  phone: string,
): Promise<AutoReplyMessage[]> {
  const state = (conversation.salesState as RegistrationState | null) ?? null;

  if (!state) {
    // Langkah pertama: minta nama
    await setSalesState(conversation.id, { step: "waiting_name" });
    return plain([
      "Halo! Sebelum kami bantu proses pesanan, kami perlu mendaftarkan Anda terlebih dahulu.\n\n" +
      "Boleh kami tahu *nama lengkap* Anda?",
    ]);
  }

  if (state.step === "waiting_name") {
    const name = text.trim();
    // Tolak sapaan/filler agar nama tidak terisi "hai", "p", dll.
    const GREETING =
      /^(ha+i+|hal+o+w*|h[ae]llo+|hi+|he+i+|hey+|p+|pagi|siang|sore|malam|test|tes|coba|oke?|ya|iya|menu|info|min|admin)$/i;
    if (name.length < 2 || GREETING.test(name) || !/[a-zA-Z]{2,}/.test(name)) {
      return plain([
        "Mohon kirim *nama lengkap* Anda (bukan sapaan) untuk melanjutkan pendaftaran 🙏",
      ]);
    }
    await setSalesState(conversation.id, { step: "waiting_email", name });
    return plain([`Terima kasih, *${name}*! Sekarang, apa *alamat email* Anda?`]);
  }

  if (state.step === "waiting_email") {
    // Extract email dari teks bebas ("email saya x@y.com" tetap kebaca).
    const match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    const email = match?.[0].toLowerCase();
    if (!email) {
      return plain(["Format email tidak valid. Contoh: nama@email.com — coba lagi?"]);
    }
    // Bounce-back (username sudah ada) → langsung daftar dengan email baru.
    if (state.username) {
      return attemptRegister(conversation, phone, { ...state, email });
    }
    await setSalesState(conversation.id, { step: "waiting_username", name: state.name, email });
    return plain([
      "Email tersimpan ✅\n\nTerakhir, mau pakai *username* apa untuk login?\n" +
      "_(huruf, angka, atau garis bawah — minimal 3 karakter)_",
    ]);
  }

  if (state.step === "waiting_username") {
    const username = normalizeUsername(text);
    if (username.length < 3) {
      return plain([
        "Username minimal *3 karakter* dan hanya boleh huruf, angka, atau garis bawah (_). Coba lagi ya 🙏",
      ]);
    }
    return attemptRegister(conversation, phone, { ...state, username });
  }

  // State tidak dikenal — reset
  await setSalesState(conversation.id, null);
  return plain(["Terjadi kesalahan. Silakan mulai ulang dengan mengirim pesan baru."]);
}

// ── Order flow ─────────────────────────────────────────────────────────────

type OrderLine = { product: SalesProduct; qty: number };

// SalesProduct dari data memory rekomendasi (order by nomor/nama TANPA lookup
// ulang by SKU yang sering gagal — SKU dari API tidak konsisten).
function memItemToProduct(i: OrderItem): SalesProduct {
  return {
    id: i.id ?? "",
    sku: i.sku,
    name: i.nameFromMemory ?? i.sku,
    price: i.priceFromMemory ?? 0,
    stock: i.stockFromMemory ?? 0,
    readyLabel: i.readyLabelFromMemory ?? "Ready",
    stokAlvamitra: 0,
    stokVendor: 0,
  };
}

// Cocokkan teks bebas ("beli Hikvision DS-... 2 unit") dengan rekomendasi
// terakhir by nama/SKU → order pakai id memory (hindari SKU mismatch).
function matchRecommendationByText(
  text: string,
  recs: ProductRecommendation[],
): OrderItem[] {
  const lower = text.toLowerCase();
  const qtyMatch = lower.match(/(\d+)\s*(?:unit|pcs|buah)/);
  const qty = qtyMatch ? parseInt(qtyMatch[1], 10) : 1;
  const items: OrderItem[] = [];
  for (const r of recs) {
    const name = r.name?.toLowerCase().trim() ?? "";
    const sku = r.sku?.toLowerCase().trim() ?? "";
    if ((name.length > 3 && lower.includes(name)) || (sku.length > 3 && lower.includes(sku))) {
      items.push({
        sku: r.sku,
        qty,
        id: r.id,
        nameFromMemory: r.name,
        priceFromMemory: r.price,
        stockFromMemory: r.stock,
        readyLabelFromMemory: r.readyLabel,
      });
    }
  }
  return items;
}

// Tambah ke cart, ambil isi cart + link, susun alternatif untuk stok kurang,
// lalu format respons. Dipakai semua jalur order.
async function finalizeOrder(
  customer: AlvamitraCustomer,
  available: OrderLine[],
  outOfStock: OrderLine[],
  notFound: string[],
): Promise<{ messages: string[]; recommendations: ProductRecommendation[] }> {
  let cartContents: CartContents = { items: [], total: 0 };
  let cartLink: string | null = null;

  if (available.length > 0) {
    await addToCart(customer, available.map(({ product, qty }) => ({ id: product.id, qty })));
    cartContents = await getCartContents(customer);
    cartLink = getCartLink(customer);
  }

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
    customer, available, outOfStock, notFound, cartContents, cartLink, alternatives,
  });

  const recommendations: ProductRecommendation[] = alternatives.map((p, i) => ({
    index: i + 1, id: p.id, sku: p.sku, name: p.name, price: p.price, stock: p.stock, readyLabel: p.readyLabel,
  }));

  return { messages, recommendations };
}

// Order dari item memory (punya id+stok) → pisah available/outOfStock, finalize.
async function orderFromMemory(
  customer: AlvamitraCustomer,
  items: OrderItem[],
): Promise<{ messages: string[]; recommendations: ProductRecommendation[] }> {
  const available: OrderLine[] = [];
  const outOfStock: OrderLine[] = [];
  for (const i of items) {
    const product = memItemToProduct(i);
    if (product.stock >= i.qty) available.push({ product, qty: i.qty });
    else outOfStock.push({ product, qty: i.qty });
  }
  return finalizeOrder(customer, available, outOfStock, []);
}

async function handleOrder(
  conversationId: string,
  text: string,
  customer: AlvamitraCustomer,
  config: ResolvedAiConfig,
): Promise<{ messages: string[]; recommendations: ProductRecommendation[] }> {
  // 1) Pilih by nomor dari rekomendasi → order langsung dari memory (id+harga+stok).
  const contextResult = extractContextIndices(text);
  if (contextResult) {
    const items = await getProductsFromContext(conversationId, contextResult.indices, contextResult.quantities);
    if (items.length === 0) {
      return {
        messages: [
          "Maaf, saya belum punya daftar rekomendasi terakhir untuk dirujuk. " +
          "Coba ketik kebutuhan Anda dulu, atau sebutkan *nama/SKU* produknya.",
        ],
        recommendations: [],
      };
    }
    return orderFromMemory(customer, items);
  }

  // 2) Sebut nama/SKU yang ADA di rekomendasi terakhir → pakai id memory.
  const recs = await getLastRecommendations(conversationId);
  const matched = matchRecommendationByText(text, recs);
  if (matched.length > 0) {
    return orderFromMemory(customer, matched);
  }

  // 3) SKU bebas (di luar rekomendasi) → lookup API by SKU.
  const skuItems = await extractSKU(text, config);
  if (skuItems.length === 0) {
    return {
      messages: [
        "Untuk memesan, sebutkan *nomor* dari daftar, atau *nama/SKU* produk.\n" +
        "Contoh: _pesan 1_  atau  _pesan DS-2CD1023G0-I 2 unit_",
      ],
      recommendations: [],
    };
  }
  const products = await lookupBySKU(skuItems.map((i) => i.sku), customer);
  const { available, outOfStock, notFound } = categorizeOrderItems(skuItems, products);
  return finalizeOrder(customer, available, outOfStock, notFound);
}

// ── Discovery flow ─────────────────────────────────────────────────────────

async function handleDiscover(
  text: string,
  customer: AlvamitraCustomer,
  config: ResolvedAiConfig,
): Promise<{ messages: string[]; recommendations: ProductRecommendation[] }> {
  // Ubah kebutuhan customer → tag (model tag-extraction, fallback rule-based).
  const { tags, reasoning } = await extractSearchCriteria(text, config);
  const products = await searchProducts({ keyword: text, tags, limit: 5, customer });
  return buildDiscoveryResponse(products, reasoning);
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
  // Honorifik: sapa pelanggan "Kak <nama lengkap>" agar sopan & konsisten dengan
  // salam harian. Lewati bila nama kosong/berupa nomor.
  const fullName = customer.name?.trim() ?? "";
  const isRealName = fullName.length > 1 && !/^[\d\s+()-]+$/.test(fullName);
  const honorific = isRealName
    ? ` Sapa pelanggan dengan sopan sebagai "Kak ${fullName}"; jangan menyebut nama tanpa "Kak".`
    : "";
  // Batas domain: cegah AI menawarkan produk non-CCTV (mis. blower/masker).
  const domainGuard =
    `Kamu asisten sales CCTV & keamanan Alvamitra (alvamitra.com). HANYA bahas ` +
    `produk CCTV/keamanan dari katalog. Jika pelanggan menyebut kebutuhan, tawarkan ` +
    `mencarikan produk CCTV yang sesuai. JANGAN pernah merekomendasikan produk ` +
    `non-CCTV (mis. blower, masker, vacuum, AC).`;
  const systemPrompt =
    `${config.systemPrompt}\n\n${domainGuard}\n\nContext: Pelanggan terdaftar bernama ${fullName || "(tidak diketahui)"}.${honorific}`.trim();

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
): Promise<AutoReplyMessage[]> {
  const { conversation, message, bot } = input;
  const text = message.text!.trim();
  const config = resolveAiConfig(bot.aiConfig);

  try {
    const phone = conversation.phoneNumber ?? null;

    // Sedang proses registrasi → lanjutkan langsung, jangan lookup ulang.
    // Mencegah timeout lookup membatalkan langkah registrasi yang berjalan.
    const inRegistration = (conversation.salesState as RegistrationState | null) ?? null;
    if (inRegistration && phone) {
      return handleRegistration(conversation, text, phone);
    }

    const customer = await findCustomerByPhone(phone);

    // Customer tidak ditemukan
    if (!customer) {
      if (!phone) {
        // Nomor belum resolve — fallback ke AI biasa
        if (!config.enabled) return [];
        const history = await buildHistory(conversation.id, message.id, conversation.memoryResetAt);
        const result = await getAiService().generateReply({ config, history, incomingText: text });
        return result.content?.trim() ? plain([result.content.trim()]) : [];
      }
      // Nomor ada tapi belum terdaftar → registration flow
      return handleRegistration(conversation, text, phone);
    }

    // Customer terdaftar — routing by intent
    const intent = detectIntent(text);

    if (intent === "SERVICE") return plain(handleService());
    if (intent === "INFO") return plain(await handleInfo(conversation, message, config));

    if (intent === "ORDER") {
      const { messages, recommendations } = await handleOrder(conversation.id, text, customer, config);
      void persistRecommendations(conversation.id, recommendations);
      return plain(messages);
    }

    if (intent === "DISCOVER") {
      const { messages, recommendations } = await handleDiscover(text, customer, config);
      void persistRecommendations(conversation.id, recommendations);
      return plain(messages);
    }

    // INQUIRY
    if (!config.enabled) return [];
    return plain(await handleInquiry(conversation, message, customer, config));
  } catch (err) {
    logger.error({ err, botId: conversation.botId }, "sales-reply gagal");
    return [];
  }
}
