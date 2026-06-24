import type { AlvamitraCustomer, CartContents, CartItem } from "@/lib/sales/types";
import { generateCartUrl, signCartToken } from "@/lib/sales/cart-token";

// Keranjang ditulis ke STORE Next.js (tb_store_keranjang) — tabel yang dibaca
// halaman /cart. Autentikasi guest via header X-Quotation-Token (signed token
// yang sama dengan link cart). BUKAN abandon_cart (tabel berbeda, tak dibaca /cart).
function storeBase(): string {
  const base = process.env.ALVAMITRA_STORE_URL;
  if (!base) throw new Error("ALVAMITRA_STORE_URL belum diisi");
  return base;
}

function cartToken(customer: AlvamitraCustomer): string {
  return signCartToken({ idPengguna: customer.id, orgCode: customer.orgCode });
}

/**
 * Tambah produk ke keranjang store (tb_store_keranjang) via POST /api/store/cart/add.
 * Return daftar Id_Produk yang berhasil dan yang gagal.
 */
export async function addToCart(
  customer: AlvamitraCustomer,
  products: { id: string; qty: number }[],
): Promise<{ success: string[]; failed: string[] }> {
  const success: string[] = [];
  const failed: string[] = [];
  const token = cartToken(customer);

  await Promise.all(
    products.map(async ({ id, qty }) => {
      try {
        const res = await fetch(`${storeBase()}/api/store/cart/add`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Quotation-Token": token,
          },
          body: JSON.stringify({ Id_Produk: id, Quantity: qty }),
          signal: AbortSignal.timeout(8_000),
        });
        const json = (await res.json().catch(() => ({}))) as { success?: boolean };
        if (res.ok && json.success) success.push(id);
        else failed.push(id);
      } catch {
        failed.push(id);
      }
    }),
  );
  return { success, failed };
}

/**
 * Generate link checkout langsung ke alvamitra.com/cart via signed token.
 * Token HMAC-SHA256 identik dengan quotation token Alvamitra — tidak butuh SmartJMP.
 * Return null bila env QUOTATION_LINK_SECRET atau ALVAMITRA_STORE_URL belum diisi.
 */
export function getCartLink(customer: AlvamitraCustomer): string | null {
  return generateCartUrl({ idPengguna: customer.id, orgCode: customer.orgCode });
}

/**
 * Ambil isi keranjang store (tb_store_keranjang) via GET /api/store/cart.
 * Return { items: [], total: 0 } bila gagal.
 */
export async function getCartContents(
  customer: AlvamitraCustomer,
): Promise<CartContents> {
  const empty: CartContents = { items: [], total: 0 };
  try {
    const res = await fetch(`${storeBase()}/api/store/cart`, {
      headers: { "X-Quotation-Token": cartToken(customer) },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return empty;

    const json = (await res.json()) as {
      success?: boolean;
      data?: {
        items?: Array<{
          Id_Produk: string; SKU: string; Nama_Produk: string;
          Quantity: number; Final_Price: string; Subtotal: number;
        }>;
        total?: number;
      };
    };

    const rows = json.data?.items;
    if (!json.success || !Array.isArray(rows)) return empty;

    const items: CartItem[] = rows.map((d) => ({
      id: String(d.Id_Produk),
      sku: d.SKU,
      name: d.Nama_Produk,
      qty: Number(d.Quantity),
      price: Number(d.Final_Price),
      subtotal: Number(d.Subtotal),
    }));
    return { items, total: json.data?.total ?? items.reduce((s, i) => s + i.subtotal, 0) };
  } catch {
    return empty;
  }
}
