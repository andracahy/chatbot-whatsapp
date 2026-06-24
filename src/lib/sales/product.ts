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

// ── Spec & tag extraction (discovery) ───────────────────────────────────────
// Token spesifikasi produk CCTV. Dipakai untuk (a) routing intent DISCOVER walau
// tanpa kata "cari" (#1), dan (b) menyusun tags untuk support/search.php (#6).

const BRANDS = ["hikvision", "dahua", "uniview", "ezviz", "hilook"];
const RESOLUTIONS = ["2mp", "4mp", "5mp", "6mp", "8mp", "1080p", "4k"];
const TYPES = ["dome", "bullet", "ptz", "turret", "nvr", "dvr"];
const LOCATIONS = ["outdoor", "indoor", "parking", "warehouse"];
// Fitur multi-kata ditangani via frasa (regex) → ditulis sebagai satu tag.
const FEATURE_PHRASES: Array<[RegExp, string]> = [
  [/night\s*vision/i, "night vision"],
  [/full\s*color/i, "full color"],
  [/colorvu/i, "colorvu"],
  [/\bpoe\b/i, "poe"],
  [/\bwifi\b/i, "wifi"],
];

const SPEC_TOKENS = new Set([...BRANDS, ...RESOLUTIONS, ...TYPES, ...LOCATIONS]);

// Sinonim Indonesia → tag (kosakata search). Fallback rule-based saat AI
// tag-extraction tak tersedia, mis. "gudang" → warehouse.
const ID_SYNONYMS: Record<string, string> = {
  gudang: "warehouse",
  parkir: "parking",
  parkiran: "parking",
  luar: "outdoor",
  dalam: "indoor",
  malam: "night vision",
  gelap: "night vision",
};

/** True bila teks memuat spesifikasi produk (brand/resolusi/tipe/lokasi/fitur). */
export function hasProductSpecs(text: string): boolean {
  if (FEATURE_PHRASES.some(([re]) => re.test(text))) return true;
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .some((w) => SPEC_TOKENS.has(w) || w in ID_SYNONYMS);
}

/** Ekstrak tag pencarian terstruktur dari pesan customer (maks 5). */
export function extractSearchTags(text: string): string[] {
  const tags: string[] = [];
  for (const [re, tag] of FEATURE_PHRASES) if (re.test(text) && !tags.includes(tag)) tags.push(tag);
  for (const w of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (SPEC_TOKENS.has(w) && !tags.includes(w)) tags.push(w);
    const syn = ID_SYNONYMS[w];
    if (syn && !tags.includes(syn)) tags.push(syn);
  }
  return tags.slice(0, 5);
}

// ── SEARCH produk (discovery) ──────────────────────────────────────────────
// Response support/search.php & sales/lookup.php memakai field flat (LookupApiProduct).
// Response product_search.php & produk_terkait.php memakai Stok bersarang (NestedStockProduct).

interface NestedStockProduct {
  Id_Produk: string | number;
  SKU: string;
  Nama_Produk: string;
  Harga_Untuk_Saya?: number;
  Stok?: {
    Sellable_Stok_Total?: number;
    Stok_Alvamitra?: number;
    Stok_Vendor?: number;
    Ready_Label?: string;
  };
}

function mapNestedStockProduct(p: NestedStockProduct): SalesProduct {
  const s = p.Stok ?? {};
  const alva = s.Stok_Alvamitra ?? 0;
  const vendor = s.Stok_Vendor ?? 0;
  return {
    id: String(p.Id_Produk),
    sku: p.SKU,
    name: p.Nama_Produk,
    price: p.Harga_Untuk_Saya ?? 0,
    stock: s.Sellable_Stok_Total ?? alva + vendor,
    readyLabel: s.Ready_Label ?? readyLabel(alva, vendor),
    stokAlvamitra: alva,
    stokVendor: vendor,
  };
}

/**
 * Cari produk discovery. Strategi (butuh customer untuk harga & stok akurat):
 * 1. support/search.php — tag + weighted scoring (paling relevan) bila ada spesifikasi.
 * 2. product_search.php — free-text bila tag kosong / hasil tag kosong.
 * 3. Fallback MySQL LIKE bila API tak tersedia.
 */
export async function searchProducts(opts: {
  keyword: string;
  /** Tag siap pakai (mis. dari AI tag-extraction). Bila kosong → diekstrak dari keyword. */
  tags?: string[];
  limit?: number;
  customer?: AlvamitraCustomer;
}): Promise<SalesProduct[]> {
  const limit = opts.limit ?? 5;
  const base = process.env.ALVAMITRA_API_BASE_URL;
  const { customer } = opts;

  if (base && customer) {
    const tags = opts.tags?.length ? opts.tags : extractSearchTags(opts.keyword);
    if (tags.length > 0) {
      const viaTags = await _searchByTags(base, customer, tags, limit);
      if (viaTags.length > 0) return viaTags;
    }
    const viaText = await _searchByText(base, customer, opts.keyword, limit);
    if (viaText.length > 0) return viaText;
  }
  return _searchProductsMysql({ keyword: opts.keyword, limit });
}

/** support/search.php — POST JSON { id_pengguna, organisasi_kode, tags, limit }. */
async function _searchByTags(
  base: string,
  customer: AlvamitraCustomer,
  tags: string[],
  limit: number,
): Promise<SalesProduct[]> {
  try {
    const res = await fetch(`${base}/api/smartbot/v1/support/search.php`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id_pengguna: customer.id,
        organisasi_kode: customer.orgCode,
        tags,
        limit,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return [];
    const json = await res.json() as { status?: string; products?: LookupApiProduct[] };
    if (json.status === "success" && Array.isArray(json.products)) {
      return json.products.slice(0, limit).map(mapApiProduct);
    }
  } catch {
    // fallthrough
  }
  return [];
}

/** product_search.php — GET ?q&Id_Pengguna&Organisasi_Kode&limit. */
async function _searchByText(
  base: string,
  customer: AlvamitraCustomer,
  keyword: string,
  limit: number,
): Promise<SalesProduct[]> {
  try {
    const url = new URL(`${base}/api/smartbot/v1/product_search.php`);
    url.searchParams.set("q", keyword);
    url.searchParams.set("Id_Pengguna", customer.id);
    url.searchParams.set("Organisasi_Kode", customer.orgCode);
    url.searchParams.set("limit", String(limit));

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return [];
    const json = await res.json() as { Status?: string; Data?: NestedStockProduct[] };
    if (json.Status === "Sukses" && Array.isArray(json.Data)) {
      return json.Data.slice(0, limit).map(mapNestedStockProduct);
    }
  } catch {
    // fallthrough
  }
  return [];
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

// ── ALTERNATIVES (produk terkait untuk stok kurang) ─────────────────────────

/**
 * Ambil produk alternatif/terkait untuk satu produk via produk_terkait.php.
 * Return [] bila API tak tersedia atau gagal. Tidak pernah throw.
 */
export async function fetchAlternatives(
  customer: AlvamitraCustomer,
  productId: string,
  limit = 3,
): Promise<SalesProduct[]> {
  const base = process.env.ALVAMITRA_API_BASE_URL;
  if (!base) return [];
  try {
    const url = new URL(`${base}/api/smartbot/v1/produk_terkait.php`);
    url.searchParams.set("Id_Produk", productId);
    url.searchParams.set("Id_Pengguna", customer.id);
    url.searchParams.set("Organisasi_Kode", customer.orgCode);
    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return [];
    const json = await res.json() as { Status?: string; Data?: NestedStockProduct[] };
    if (json.Status !== "Sukses" || !Array.isArray(json.Data)) return [];
    return json.Data.slice(0, limit).map(mapNestedStockProduct);
  } catch {
    return [];
  }
}
