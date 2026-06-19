import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { ProductRecommendation } from "@/lib/sales/types";

/**
 * Simpan rekomendasi produk ke metadata message outbound.
 * Dipanggil setelah bot kirim daftar produk, agar bisa di-reference "pesan nomor 2".
 * Merge dengan metadata yang sudah ada (tidak menimpa field lain).
 */
export async function saveRecommendations(
  messageId: string,
  products: ProductRecommendation[],
): Promise<void> {
  const existing = await prisma.message.findUnique({
    where: { id: messageId },
    select: { metadata: true },
  });
  const base =
    existing?.metadata && typeof existing.metadata === "object" && !Array.isArray(existing.metadata)
      ? (existing.metadata as Record<string, unknown>)
      : {};

  await prisma.message.update({
    where: { id: messageId },
    data: {
      metadata: { ...base, productRecommendations: products } as unknown as Prisma.InputJsonValue,
    },
  });
}

/**
 * Ambil rekomendasi produk terakhir dari history percakapan.
 * Robust: scan beberapa message OUTBOUND terbaru dan ambil yang BENAR-BENAR
 * punya productRecommendations non-kosong — bukan sekadar "metadata apa pun"
 * (mencegah ke-skip oleh message ber-metadata lain yang lebih baru).
 */
export async function getLastRecommendations(
  conversationId: string,
): Promise<ProductRecommendation[]> {
  const candidates = await prisma.message.findMany({
    where: {
      conversationId,
      direction: "OUTBOUND",
      metadata: { not: Prisma.AnyNull },
    },
    orderBy: { timestamp: "desc" },
    take: 15,
  });

  for (const msg of candidates) {
    const meta = msg.metadata as { productRecommendations?: ProductRecommendation[] } | null;
    const recs = meta?.productRecommendations;
    if (Array.isArray(recs) && recs.length > 0) return recs;
  }
  return [];
}
