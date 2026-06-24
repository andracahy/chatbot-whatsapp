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

/** Lookup gagal karena timeout / DB error (status TAK DIKETAHUI) — beda dari
 *  "tidak ditemukan". Pemanggil JANGAN menganggap pelanggan belum terdaftar. */
export class CustomerLookupError extends Error {}

/**
 * Cari customer lengkap by nomor telepon WhatsApp. Timeout 3s.
 * - resolve `null` → benar-benar TIDAK ADA di DB (boleh lanjut registrasi).
 * - throw `CustomerLookupError` → timeout/DB error (status tak diketahui;
 *   jangan paksa registrasi, pelanggan bisa saja sudah terdaftar).
 */
export async function findCustomerByPhone(
  waPhone: string | null | undefined,
): Promise<AlvamitraCustomer | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new CustomerLookupError("lookup timeout")),
      DB_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([_findCustomerByPhone(waPhone), timeout]);
  } catch (err) {
    if (err instanceof CustomerLookupError) throw err;
    throw new CustomerLookupError(err instanceof Error ? err.message : String(err));
  } finally {
    clearTimeout(timer);
  }
}

// Bentuk respons register_n8n.php. SUKSES tidak mengembalikan Id_Pengguna —
// hanya Username/Nomor_Telpon/Email/Nama_*; Id_Pengguna diambil via lookup DB.
interface RegisterApiResponse {
  Status: "Sukses" | "Gagal";
  Username?: string;
  Password_Default?: string;
  Nomor_Telpon?: string;
  Email?: string;
  Nama_Depan?: string;
  Nama_Belakang?: string;
  Keterangan_Error?: string[] | string;
}

/** Registrasi ditolak API. reason menentukan field mana yang diminta ulang. */
export class RegisterError extends Error {
  constructor(
    public reason: "email_taken" | "username_taken" | "unknown",
    message: string,
  ) {
    super(message);
    this.name = "RegisterError";
  }
}

/** Hasil registrasi sukses: data customer + password default untuk ditampilkan. */
export interface RegisterResult {
  customer: AlvamitraCustomer;
  defaultPassword: string;
}

/**
 * Daftarkan customer baru ke Alvamitra via API.
 * Throw `RegisterError` bila API menolak (email_taken / username_taken / unknown).
 */
export async function registerCustomer(opts: {
  name: string;
  email: string;
  username: string; // username login pilihan customer
  phone: string; // format 628...
  lid?: string;  // JID @lid bila tersedia
}): Promise<RegisterResult> {
  const base = process.env.ALVAMITRA_API_BASE_URL;
  if (!base) throw new Error("ALVAMITRA_API_BASE_URL belum diisi");

  // Pisah nama lengkap → Nama_Depan + Nama_Belakang. Tanpa ini, PHP fallback
  // mengisi Nama_Depan dengan username.
  const cleanName = opts.name.trim();
  const [namaDepan, ...sisaNama] = cleanName.split(/\s+/);
  const namaBelakang = sisaNama.join(" ");

  const body = new URLSearchParams({
    Username: opts.username,
    Email: opts.email,
    Nomor_Telpon: opts.phone,
    Nama_Depan: namaDepan || cleanName,
    Nama_Belakang: namaBelakang,
    ...(opts.lid ? { lid: opts.lid } : {}),
  });

  const res = await fetch(`${base}/api/core/v2/register_n8n.php`, {
    method: "POST",
    body,
    signal: AbortSignal.timeout(8_000),
  });

  // Baca respons mentah dulu agar penyebab gagal tetap terlihat walau bukan JSON
  // valid / bentuk tak terduga (API PHP kadang balas teks/HTML saat error).
  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`Registrasi HTTP ${res.status}: ${raw.slice(0, 300)}`);
  }

  let json: RegisterApiResponse;
  try {
    json = JSON.parse(raw) as RegisterApiResponse;
  } catch {
    throw new Error(`Registrasi: respons bukan JSON — ${raw.slice(0, 300)}`);
  }

  if (json.Status !== "Sukses") {
    // Keterangan_Error bisa array atau string; sertakan raw bila keduanya kosong.
    const err = json.Keterangan_Error;
    const detail = Array.isArray(err)
      ? err.join(", ")
      : typeof err === "string"
        ? err
        : raw.slice(0, 300);
    // Reason khusus agar bot minta ulang field yang bentrok saja.
    const reason: RegisterError["reason"] = /username.*(sudah|digunakan|dipakai)/i.test(detail)
      ? "username_taken"
      : /email.*(sudah|terdaftar|digunakan)/i.test(detail)
        ? "email_taken"
        : "unknown";
    throw new RegisterError(reason, detail);
  }

  // Password default (sama untuk semua, di-hash bcrypt di server) — ditampilkan
  // ke customer agar bisa login lalu menggantinya.
  const defaultPassword = json.Password_Default ?? "";

  // Sukses — ambil data lengkap (termasuk Id_Pengguna) dari DB by nomor.
  // Lookup bisa timeout (CustomerLookupError) → pakai fallback, jangan gagalkan.
  const customer = await findCustomerByPhone(opts.phone).catch(() => null);
  if (customer) return { customer, defaultPassword };

  // Fallback bila DB belum ter-replikasi: bangun dari respons API (Id kosong,
  // terisi pada lookup berikutnya). Status sukses → jangan lempar error.
  const name =
    `${json.Nama_Depan ?? ""} ${json.Nama_Belakang ?? ""}`.trim() || opts.name;
  return {
    customer: {
      id: "",
      orgCode: "",
      username: json.Username ?? opts.username,
      name,
      phone: json.Nomor_Telpon ?? opts.phone,
    },
    defaultPassword,
  };
}
