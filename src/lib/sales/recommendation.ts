import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { ProductRecommendation } from "@/lib/sales/types";

/**
 * Simpan rekomendasi produk ke metadata message outbound.
 * Dipanggil setelah bot kirim daftar produk, agar bisa di-reference "pesan nomor 2".
 */
export async function saveRecommendations(
  messageId: string,
  products: ProductRecommendation[],
): Promise<void> {
  await prisma.message.update({
    where: { id: messageId },
    data: { metadata: { productRecommendations: products } as unknown as Prisma.InputJsonValue },
  });
}

/**
 * Ambil rekomendasi produk terakhir dari history percakapan.
 * Cari message terbaru yang punya metadata.productRecommendations.
 */
export async function getLastRecommendations(
  conversationId: string,
): Promise<ProductRecommendation[]> {
  const msg = await prisma.message.findFirst({
    where: {
      conversationId,
      metadata: { not: Prisma.AnyNull },
    },
    orderBy: { timestamp: "desc" },
  });

  if (!msg?.metadata) return [];
  const meta = msg.metadata as { productRecommendations?: ProductRecommendation[] };
  return meta.productRecommendations ?? [];
}
