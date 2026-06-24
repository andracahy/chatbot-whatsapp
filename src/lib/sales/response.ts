import type {
  AlvamitraCustomer,
  SalesProduct,
  CartContents,
  ProductRecommendation,
} from "@/lib/sales/types";

function fmtRupiah(n: number): string {
  return `Rp${n.toLocaleString("id-ID")}`;
}

/**
 * Format pesan respons order. Kirim sebagai array pesan berurutan.
 */
export function buildOrderResponse(opts: {
  customer: AlvamitraCustomer;
  available: Array<{ product: SalesProduct; qty: number }>;
  outOfStock: Array<{ product: SalesProduct; qty: number }>;
  notFound: string[];
  cartContents: CartContents;
  cartLink: string | null;
  alternatives?: SalesProduct[];
}): string[] {
  const { customer, available, outOfStock, notFound, cartContents, cartLink } = opts;
  const alternatives = opts.alternatives ?? [];
  const lines: string[] = [];

  if (available.length > 0) {
    lines.push("✅ *Berhasil ditambahkan ke keranjang:*");
    for (const { product, qty } of available) {
      lines.push(`• ${product.name} × ${qty} — ${fmtRupiah(product.price)}/unit`);
      lines.push(`  📦 ${product.readyLabel}`);
    }
  }

  if (outOfStock.length > 0) {
    lines.push("\n⚠️ *Stok tidak mencukupi:*");
    for (const { product, qty } of outOfStock) {
      lines.push(`• ${product.name} × ${qty} (stok ada: ${product.stock})`);
    }
  }

  if (notFound.length > 0) {
    lines.push("\n❌ *Produk tidak ditemukan:*");
    for (const sku of notFound) {
      lines.push(`• ${sku}`);
    }
  }

  const messages: string[] = [];
  if (lines.length > 0) messages.push(lines.join("\n").trim());

  if (cartContents.items.length > 0) {
    const cartLines = [`🛒 *Keranjang ${customer.name}:*`];
    for (const item of cartContents.items) {
      cartLines.push(`• ${item.name} × ${item.qty} = ${fmtRupiah(item.subtotal)}`);
    }
    cartLines.push(`\n💰 *Total: ${fmtRupiah(cartContents.total)}*`);
    messages.push(cartLines.join("\n"));
  }

  if (cartLink) {
    messages.push(`🔗 *Link checkout:*\n${cartLink}\n\nSilakan selesaikan pembayaran melalui link di atas.`);
  }

  // Alternatif untuk produk yang stoknya tidak mencukupi — bernomor agar bisa
  // dipesan via "pesan nomor [angka]". Numbering = index dalam array ini.
  if (alternatives.length > 0) {
    const altLines = ["🔄 *Alternatif yang tersedia:*\n"];
    alternatives.forEach((p, i) => {
      const stokIcon = p.stock > 0 ? "✅" : "❌";
      altLines.push(
        `*${i + 1}.* ${p.name}\n` +
        `   💰 ${fmtRupiah(p.price)}  ${stokIcon} ${p.readyLabel}\n` +
        `   SKU: \`${p.sku}\``,
      );
    });
    altLines.push(`\nKetik *"pesan nomor [angka]"* untuk memesan alternatif.`);
    messages.push(altLines.join("\n"));
  }

  if (messages.length === 0) {
    messages.push("Maaf, tidak ada produk yang berhasil diproses. Silakan coba lagi.");
  }

  return messages;
}

/**
 * Format daftar rekomendasi produk bernomor untuk discovery.
 */
export function buildDiscoveryResponse(
  products: SalesProduct[],
  reasoning?: string,
): {
  messages: string[];
  recommendations: ProductRecommendation[];
} {
  if (products.length === 0) {
    return {
      messages: [
        "Maaf, belum ada produk yang cocok. Boleh dijelaskan lebih detail kebutuhannya?\n" +
        "Contoh: _kamera outdoor 4MP buat gudang_",
      ],
      recommendations: [],
    };
  }

  const recommendations: ProductRecommendation[] = products.map((p, i) => ({
    index: i + 1,
    id: p.id,
    sku: p.sku,
    name: p.name,
    price: p.price,
    stock: p.stock,
    readyLabel: p.readyLabel,
  }));

  // Blok dipisah baris kosong agar mudah dibaca (tidak padat/noise).
  const blocks: string[] = [];

  // Alasan dari tag-extraction (bila ada) → transparansi ke customer.
  if (reasoning?.trim()) blocks.push(`💡 ${reasoning.trim()}`);
  blocks.push("*Rekomendasi produk untuk Anda:*");

  for (const rec of recommendations) {
    const stok = rec.stock > 0 ? `✅ ${rec.readyLabel}` : "❌ Stok habis";
    blocks.push(
      `*${rec.index}. ${rec.name}*\n` +
      `💰 ${fmtRupiah(rec.price)}  ·  ${stok}`,
    );
  }

  blocks.push(
    `*Cara pesan:*\n` +
    `• Ketik nomornya — contoh: *pesan 1* atau *pesan 1 2 unit*\n` +
    `• Atau sebut nama produknya`,
  );

  return { messages: [blocks.join("\n\n")], recommendations };
}
