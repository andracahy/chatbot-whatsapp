import type { AlvamitraCustomer, CartContents, CartItem } from "@/lib/sales/types";

function alvaBase(): string {
  const base = process.env.ALVAMITRA_API_BASE_URL;
  if (!base) throw new Error("ALVAMITRA_API_BASE_URL belum diisi");
  return base;
}

function smartjmpBase(): string {
  const base = process.env.SMARTJMP_API_BASE_URL;
  if (!base) throw new Error("SMARTJMP_API_BASE_URL belum diisi");
  return base;
}

/**
 * Tambah produk ke abandon cart Alvamitra.
 * Return daftar Id_Produk yang berhasil dan yang gagal.
 */
export async function addToCart(
  customer: AlvamitraCustomer,
  products: { id: string; qty: number }[],
): Promise<{ success: string[]; failed: string[] }> {
  const success: string[] = [];
  const failed: string[] = [];

  await Promise.all(
    products.map(async ({ id, qty }) => {
      try {
        const body = new URLSearchParams({
          Id_Pengguna: customer.id,
          Organisasi_Kode: customer.orgCode,
          Id_Produk: id,
          QTY: String(qty),
        });
        const res = await fetch(
          `${alvaBase()}/api/alva_store/v1/abandon_cart/create.php`,
          { method: "POST", body, signal: AbortSignal.timeout(8_000) },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json() as { Status: string };
        if (json.Status === "Sukses") success.push(id);
        else failed.push(id);
      } catch {
        failed.push(id);
      }
    }),
  );
  return { success, failed };
}

/**
 * Generate link checkout via SmartJMP. Return null bila gagal.
 */
export async function getCartLink(
  customer: AlvamitraCustomer,
): Promise<string | null> {
  try {
    const body = new URLSearchParams({
      Id_Pengguna: customer.id,
      Username: customer.username,
      Organisasi_Kode: customer.orgCode,
    });
    const res = await fetch(
      `${smartjmpBase()}/api/chatbot/generate_cart_link.php`,
      { method: "POST", body, signal: AbortSignal.timeout(15_000) },
    );
    if (!res.ok) return null;
    const json = await res.json() as {
      status: string;
      data?: { link_pendek_url: string; link_pendek: string; link_panjang: string };
    };
    if (json.status !== "success" || !json.data) return null;
    return json.data.link_pendek_url ?? json.data.link_panjang ?? null;
  } catch {
    return null;
  }
}

/**
 * Ambil isi keranjang aktif. Return { items: [], total: 0 } bila gagal.
 */
export async function getCartContents(
  customer: AlvamitraCustomer,
): Promise<CartContents> {
  const empty: CartContents = { items: [], total: 0 };
  try {
    const url = new URL(`${alvaBase()}/api/alva_store/v1/abandon_cart/read_list.php`);
    url.searchParams.set("Id_Pengguna", customer.id);
    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return empty;

    const json = await res.json() as {
      Status: string;
      Data?: Array<{
        Id_Produk: string; SKU: string; Nama_Produk: string;
        QTY: number; Harga: number; Sub_Total: number;
      }>;
      Total_Harga_Pada_Keranjang?: number;
    };

    if (json.Status !== "Sukses" || !Array.isArray(json.Data)) return empty;

    const items: CartItem[] = json.Data.map((d) => ({
      id: String(d.Id_Produk),
      sku: d.SKU,
      name: d.Nama_Produk,
      qty: Number(d.QTY),
      price: Number(d.Harga),
      subtotal: Number(d.Sub_Total),
    }));
    return { items, total: json.Total_Harga_Pada_Keranjang ?? items.reduce((s, i) => s + i.subtotal, 0) };
  } catch {
    return empty;
  }
}
