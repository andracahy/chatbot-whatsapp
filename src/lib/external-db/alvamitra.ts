import type { RowDataPacket } from "mysql2";
import { getMysqlPool } from "@/lib/external-db/mysql-pool";
import { phoneCandidates } from "@/lib/phone";

// DB Alvamitra (MySQL, read+write). Connection string di env ALVAMITRA_DATABASE_URL.
// Tabel pengguna: `tb_data_pengguna` (kolom asli: Nama_Depan, Nama_Belakang,
// Nomor_Telpon, lid). Catatan: kolom `lid` saat ini KOSONG di semua baris →
// pencocokan pakai Nomor_Telpon, bukan LID.

export function alvamitraDb() {
  return getMysqlPool("alvamitra", "ALVAMITRA_DATABASE_URL");
}

/**
 * Cari nama pengguna by nomor telepon WhatsApp. Cocokkan dengan `Nomor_Telpon`
 * yang dinormalisasi (buang spasi/dash/plus) terhadap kandidat 62/0/polos.
 * Return "{Nama_Depan} {Nama_Belakang}" (trim) atau null bila tak ada.
 */
export async function findNamaByPhone(
  waPhone: string | null | undefined,
): Promise<string | null> {
  const candidates = phoneCandidates(waPhone);
  if (candidates.length === 0) return null;

  const named: Record<string, string> = {};
  candidates.forEach((c, i) => (named[`p${i}`] = c));
  const inList = candidates.map((_, i) => `:p${i}`).join(",");

  const [rows] = await alvamitraDb().query<RowDataPacket[]>(
    `SELECT Nama_Depan, Nama_Belakang FROM tb_data_pengguna
     WHERE REPLACE(REPLACE(REPLACE(Nomor_Telpon, ' ', ''), '-', ''), '+', '') IN (${inList})
     LIMIT 1`,
    named,
  );
  const row = rows[0];
  if (!row) return null;
  const full = `${row.Nama_Depan ?? ""} ${row.Nama_Belakang ?? ""}`.trim();
  return full || null;
}
