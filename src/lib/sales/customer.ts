import type { RowDataPacket, ResultSetHeader } from "mysql2";
import { alvamitraDb } from "@/lib/external-db/alvamitra";
import { phoneCandidates } from "@/lib/phone";
import type { AlvamitraCustomer } from "@/lib/sales/types";

const DB_TIMEOUT_MS = 3_000;

async function _findCustomerByPhone(
  waPhone: string | null | undefined,
): Promise<AlvamitraCustomer | null> {
  const candidates = phoneCandidates(waPhone);
  if (candidates.length === 0) return null;

  const named: Record<string, string> = {};
  candidates.forEach((c, i) => (named[`p${i}`] = c));
  const inList = candidates.map((_, i) => `:p${i}`).join(",");

  const [rows] = await alvamitraDb().query<RowDataPacket[]>(
    `SELECT Id_Pengguna, Organisasi_Kode, Username,
            Nama_Depan, Nama_Belakang, Nomor_Telpon
     FROM tb_data_pengguna
     WHERE REPLACE(REPLACE(REPLACE(Nomor_Telpon, ' ', ''), '-', ''), '+', '') IN (${inList})
     LIMIT 1`,
    named,
  );
  const row = rows[0];
  if (!row) return null;

  return {
    id: String(row.Id_Pengguna),
    orgCode: String(row.Organisasi_Kode ?? ""),
    username: String(row.Username ?? ""),
    name: `${row.Nama_Depan ?? ""} ${row.Nama_Belakang ?? ""}`.trim(),
    phone: String(row.Nomor_Telpon ?? ""),
  };
}

/**
 * Cari customer lengkap by nomor telepon WhatsApp. Timeout 3s.
 * Return null bila tidak ditemukan atau timeout.
 */
export function findCustomerByPhone(
  waPhone: string | null | undefined,
): Promise<AlvamitraCustomer | null> {
  return Promise.race([
    _findCustomerByPhone(waPhone),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), DB_TIMEOUT_MS)),
  ]);
}

interface RegisterApiResponse {
  Status: "Sukses" | "Gagal";
  Id_Pengguna?: string;
  Keterangan_Error?: string[];
}

/**
 * Daftarkan customer baru ke Alvamitra via API.
 * Throw bila API gagal atau Status !== "Sukses".
 */
export async function registerCustomer(opts: {
  name: string;
  email: string;
  phone: string; // format 628...
  lid?: string;  // JID @lid bila tersedia
}): Promise<AlvamitraCustomer> {
  const base = process.env.ALVAMITRA_API_BASE_URL;
  if (!base) throw new Error("ALVAMITRA_API_BASE_URL belum diisi");

  const body = new URLSearchParams({
    Username: opts.phone,
    Email: opts.email,
    Nomor_Telpon: opts.phone,
    ...(opts.lid ? { lid: opts.lid } : {}),
  });

  const res = await fetch(`${base}/api/core/v2/register_n8n.php`, {
    method: "POST",
    body,
    signal: AbortSignal.timeout(8_000),
  });

  if (!res.ok) throw new Error(`Registrasi HTTP ${res.status}`);

  const json = (await res.json()) as RegisterApiResponse;
  if (json.Status !== "Sukses" || !json.Id_Pengguna) {
    const detail = json.Keterangan_Error?.join(", ") ?? "tidak diketahui";
    throw new Error(`Registrasi gagal: ${detail}`);
  }

  // Ambil data lengkap dari DB setelah registrasi
  const customer = await findCustomerByPhone(opts.phone);
  if (!customer) {
    // Fallback: bangun dari data yang ada
    return {
      id: json.Id_Pengguna,
      orgCode: "",
      username: opts.phone,
      name: opts.name,
      phone: opts.phone,
    };
  }
  return customer;
}
