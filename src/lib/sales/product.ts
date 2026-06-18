import type { RowDataPacket } from "mysql2";
import { alvamitraDb } from "@/lib/external-db/alvamitra";
import type { AlvamitraCustomer, SalesProduct, OrderItem } from "@/lib/sales/types";

// ── LOOKUP by SKU ──────────────────────────────────────────────────────────

interface LookupApiProduct {
  Id_Produk: string;
  SKU: string;
  Nama_Produk: string;
  Stok_Alva_Mitra?: number;
  Stok_Vendor?: number;
  Sellable_Stok_Total?: number;
  Harga_Untuk_Saya?: number;
  Ready_Label?: string;
}

function readyLabel(alva: number, vendor: number): string {
  if (alva > 0) return "Ready";
  if (vendor > 0) return "Ready Dalam 3 - 5 Jam";
  return "Back Order";
}

function mapApiProduct(p: LookupApiProduct): SalesProduct {
  const stokAlvamitra = p.Stok_Alva_Mitra ?? 0;
  const stokVendor = p.Stok_Vendor ?? 0;
  return {
    id: String(p.Id_Produk),
    sku: p.SKU,
    name: p.Nama_Produk,
    price: p.Harga_Untuk_Saya ?? 0,
    stock: p.Sellable_Stok_Total ?? stokAlvamitra + stokVendor,
    readyLabel: p.Ready_Label ?? readyLabel(stokAlvamitra, stokVendor),
    stokAlvamitra,
    stokVendor,
  };
}

/**
 * Lookup produk by SKU via Alvamitra API — harga spesifik customer + stok.
 * Fallback ke MySQL bila API tidak tersedia.
 */
export async function lookupBySKU(
  skus: string[],
  customer: AlvamitraCustomer,
): Promise<SalesProduct[]> {
  const base = process.env.ALVAMITRA_API_BASE_URL;
  if (!base) return _lookupBySKUMysql(skus);

  try {
    const res = await fetch(`${base}/api/smartbot/v1/sales/lookup.php`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id_pengguna: customer.id,
        organisasi_kode: customer.orgCode,
        skus,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const json = await res.json() as { status: string; products?: LookupApiProduct[] };
    if (json.status === "success" && Array.isArray(json.products)) {
      return json.products.map(mapApiProduct);
    }
  } catch {
    // fallthrough ke MySQL
  }
  return _lookupBySKUMysql(skus);
}

async function _lookupBySKUMysql(skus: string[]): Promise<SalesProduct[]> {
  if (skus.length === 0) return [];
  const named: Record<string, string> = {};
  skus.forEach((s, i) => (named[`s${i}`] = s));
  const inList = skus.map((_, i) => `:s${i}`).join(",");

  const [rows] = await alvamitraDb().query<RowDataPacket[]>(
    `SELECT Id_Produk, SKU, Nama_Produk, Sellable_Stok, Bukan_Harga_Anggota
     FROM tb_store_produk
     WHERE SKU IN (${inList}) AND Status = 'Aktif' AND Id_Vendor = '1'`,
    named,
  );
  return rows.map((r) => ({
    id: String(r.Id_Produk),
    sku: r.SKU as string,
    name: r.Nama_Produk as string,
    price: Number(r.Bukan_Harga_Anggota ?? 0),
    stock: Number(r.Sellable_Stok ?? 0),
    readyLabel: readyLabel(Number(r.Sellable_Stok ?? 0), 0),
    stokAlvamitra: Number(r.Sellable_Stok ?? 0),
    stokVendor: 0,
  }));
}

// ── SEARCH produk (discovery) ──────────────────────────────────────────────

interface SearchApiResult {
  Id_Produk?: string;
  SKU?: string;
  Nama_Produk?: string;
  Sellable_Stok?: number;
  Bukan_Harga_Anggota?: number;
}

/**
 * Cari produk by keyword bebas. Coba API dulu, fallback MySQL relevance scoring.
 */
export async function searchProducts(opts: {
  keyword: string;
  resolusi?: string;
  isIpCam?: boolean;
  isAnalog?: boolean;
  limit?: number;
}): Promise<SalesProduct[]> {
  const limit = opts.limit ?? 5;
  const base = process.env.ALVAMITRA_API_BASE_URL;

  if (base) {
    try {
      const url = new URL(`${base}/api/smartbot/v1/product_search.php`);
      url.searchParams.set("keyword", opts.keyword);
      url.searchParams.set("limit", String(limit));

      const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8_000) });
      if (res.ok) {
        const json = await res.json() as { products?: SearchApiResult[] };
        if (Array.isArray(json.products) && json.products.length > 0) {
          return json.products.slice(0, limit).map((p) => ({
            id: String(p.Id_Produk ?? ""),
            sku: p.SKU ?? "",
            name: p.Nama_Produk ?? "",
            price: Number(p.Bukan_Harga_Anggota ?? 0),
            stock: Number(p.Sellable_Stok ?? 0),
            readyLabel: readyLabel(Number(p.Sellable_Stok ?? 0), 0),
            stokAlvamitra: Number(p.Sellable_Stok ?? 0),
            stokVendor: 0,
          }));
        }
      }
    } catch {
      // fallthrough ke MySQL
    }
  }
  return _searchProductsMysql(opts);
}

async function _searchProductsMysql(opts: {
  keyword: string;
  resolusi?: string;
  isIpCam?: boolean;
  isAnalog?: boolean;
  limit?: number;
}): Promise<SalesProduct[]> {
  const limit = opts.limit ?? 5;
  const kw = `%${opts.keyword}%`;

  const [rows] = await alvamitraDb().query<RowDataPacket[]>(
    `SELECT Id_Produk, SKU, Nama_Produk, Sellable_Stok, Bukan_Harga_Anggota
     FROM tb_store_produk
     WHERE Status = 'Aktif' AND Id_Vendor = '1'
       AND (Nama_Produk LIKE :kw OR SKU LIKE :kw OR Id_Tag LIKE :kw)
     ORDER BY Sellable_Stok DESC
     LIMIT :limit`,
    { kw, limit },
  );
  return rows.map((r) => ({
    id: String(r.Id_Produk),
    sku: r.SKU as string,
    name: r.Nama_Produk as string,
    price: Number(r.Bukan_Harga_Anggota ?? 0),
    stock: Number(r.Sellable_Stok ?? 0),
    readyLabel: readyLabel(Number(r.Sellable_Stok ?? 0), 0),
    stokAlvamitra: Number(r.Sellable_Stok ?? 0),
    stokVendor: 0,
  }));
}

// ── Categorize order items ─────────────────────────────────────────────────

export interface CategorizedOrder {
  available: Array<{ product: SalesProduct; qty: number }>;
  outOfStock: Array<{ product: SalesProduct; qty: number }>;
  notFound: string[]; // SKU yang tidak ketemu
}

export function categorizeOrderItems(
  items: OrderItem[],
  products: SalesProduct[],
): CategorizedOrder {
  const bySkuUpper = new Map(products.map((p) => [p.sku.toUpperCase(), p]));
  const available: CategorizedOrder["available"] = [];
  const outOfStock: CategorizedOrder["outOfStock"] = [];
  const notFound: string[] = [];

  for (const item of items) {
    const product = bySkuUpper.get(item.sku.toUpperCase());
    if (!product) {
      notFound.push(item.sku);
    } else if (product.stock >= item.qty) {
      available.push({ product, qty: item.qty });
    } else {
      outOfStock.push({ product, qty: item.qty });
    }
  }
  return { available, outOfStock, notFound };
}
