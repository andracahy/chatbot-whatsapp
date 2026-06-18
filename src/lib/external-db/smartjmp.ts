import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { getMysqlPool } from "@/lib/external-db/mysql-pool";

// DB SmartJMP (MySQL, read + write). Connection string di env SMARTJMP_DATABASE_URL.
// Skema dikelola tim SmartJMP — TEMPLATE di bawah hanya contoh; ganti nama
// tabel/kolom sesuai skema asli.

export function smartjmpDb() {
  return getMysqlPool("smartjmp", "SMARTJMP_DATABASE_URL");
}

// ── TEMPLATE READ ──────────────────────────────────────────────────────────

export interface SmartjmpProduct {
  id: number;
  name: string;
  price: number;
}

/** Contoh ambil daftar produk. Sesuaikan tabel/kolom. */
export async function getSmartjmpProducts(limit = 50): Promise<SmartjmpProduct[]> {
  const [rows] = await smartjmpDb().query<(SmartjmpProduct & RowDataPacket)[]>(
    "SELECT id, name, price FROM products ORDER BY id DESC LIMIT :limit",
    { limit },
  );
  return rows;
}

/** Contoh ambil 1 produk by id. */
export async function getSmartjmpProduct(
  id: number,
): Promise<SmartjmpProduct | null> {
  const [rows] = await smartjmpDb().query<(SmartjmpProduct & RowDataPacket)[]>(
    "SELECT id, name, price FROM products WHERE id = :id LIMIT 1",
    { id },
  );
  return rows[0] ?? null;
}

// ── TEMPLATE WRITE (hapus bila tak perlu tulis) ──────────────────────────────

/** Contoh insert. Return id baris baru. */
export async function createSmartjmpProduct(data: {
  name: string;
  price: number;
}): Promise<number> {
  const [res] = await smartjmpDb().execute<ResultSetHeader>(
    "INSERT INTO products (name, price) VALUES (:name, :price)",
    data,
  );
  return res.insertId;
}

/** Contoh update. Return jumlah baris terpengaruh. */
export async function updateSmartjmpProduct(
  id: number,
  data: { name: string; price: number },
): Promise<number> {
  const [res] = await smartjmpDb().execute<ResultSetHeader>(
    "UPDATE products SET name = :name, price = :price WHERE id = :id",
    { ...data, id },
  );
  return res.affectedRows;
}
