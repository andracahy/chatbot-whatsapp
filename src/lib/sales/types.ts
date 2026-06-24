// Tipe bersama untuk modul sales (customer, produk, cart, rekomendasi).

export interface AlvamitraCustomer {
  id: string;      // Id_Pengguna
  orgCode: string; // Organisasi_Kode
  username: string;
  name: string;    // Nama_Depan + Nama_Belakang
  phone: string;   // Nomor_Telpon (as stored in DB)
}

export interface SalesProduct {
  id: string;             // Id_Produk
  sku: string;
  name: string;
  price: number;          // Harga_Untuk_Saya (harga spesifik customer dari API)
  stock: number;          // Sellable_Stok_Total
  readyLabel: string;     // "Ready" | "Ready Dalam 3 - 5 Jam" | "Back Order"
  stokAlvamitra: number;
  stokVendor: number;
}

export interface OrderItem {
  sku: string;
  qty: number;
  id?: string;            // Id_Produk jika sudah diketahui dari context
  // Data dari memory (context order) — opsional
  nameFromMemory?: string;
  priceFromMemory?: number;
  stockFromMemory?: number;
  readyLabelFromMemory?: string;
}

export interface CartItem {
  id: string;
  sku: string;
  name: string;
  qty: number;
  price: number;
  subtotal: number;
}

export interface CartContents {
  items: CartItem[];
  total: number;
}

export interface ProductRecommendation {
  index: number;      // 1, 2, 3... untuk context order "pesan nomor 2"
  id: string;         // Id_Produk
  sku: string;
  name: string;
  price: number;      // Harga_Untuk_Saya
  stock: number;
  readyLabel: string;
}

// State mesin registrasi in-chat (disimpan di Conversation.salesState).
export type RegistrationStep =
  | "waiting_name"
  | "waiting_email"
  | "waiting_username";

export interface RegistrationState {
  step: RegistrationStep;
  name?: string; // tersedia setelah step waiting_name selesai
  email?: string; // tersedia setelah step waiting_email selesai
  username?: string; // tersedia setelah step waiting_username selesai
}
