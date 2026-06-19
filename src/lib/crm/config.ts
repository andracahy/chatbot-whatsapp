import { prisma } from "@/lib/db";
import { decrypt } from "@/lib/crypto";

// Konfigurasi integrasi CRM SmartJMP (HTTP, di luar SMARTJMP_DATABASE_URL MySQL).
// Port dari project lama `chatbot` (apiEndpoints.ts + constants.ts CRM_CONFIG).

export function smartjmpBaseUrl(): string {
  return process.env.SMARTJMP_API_BASE || "https://stagingintranet.bogorcctv.com";
}

export const SMARTJMP_ENDPOINTS = {
  CRM_CALL_CREATE: "/master/jmp_crm/page/crm_call/api/crm_call.php",
  CRM_ACCOUNT_LIST: "/master/jmp_crm/page/crm_call/tambahan/ajax_get_select_account.php",
  CRM_ACCOUNT_LOOKUP: "/master/jmp_crm/page/crm_account/api/crm_account_api.php",
} as const;

export const CRM_CONFIG = {
  ACCOUNT_LOOKUP_TIMEOUT_MS: Number(process.env.CRM_ACCOUNT_TIMEOUT) || 8000,
  EXPORT_CALL_TIMEOUT_MS: Number(process.env.CRM_EXPORT_CALL_TIMEOUT) || 30000,
  MAX_ATTACHMENT_IMAGES: Number(process.env.CRM_MAX_ATTACHMENTS) || 10,
  ATTACHMENT_ALLOWED_MIME: ["image/jpeg", "image/png"],
  FALLBACK_TOKEN: process.env.CRM_CALL_API_KEY || "",
} as const;

export const VALID_CALL_PURPOSES = [
  "Serie",
  "Spec",
  "Service",
  "Tagihan",
  "Promo",
  "Undangan",
  "Jalin Hubungan",
  "Konfirmasi Pembayaran",
  "Quotation",
] as const;
export type CallPurpose = (typeof VALID_CALL_PURPOSES)[number];
export type CallType = "Inbound" | "Outbound";

export class CrmKeyError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 412) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/**
 * Resolve token CRM untuk user: pakai key tersimpan (decrypt) → fallback service
 * account env → else lempar MISSING_CRM_KEY (412). Per-user diutamakan untuk atribusi.
 */
export async function resolveUserCrmToken(userId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { crmApiKey: true },
  });
  if (user?.crmApiKey) {
    try {
      return decrypt(user.crmApiKey);
    } catch {
      throw new CrmKeyError(
        "DECRYPT_FAIL",
        "Gagal membaca API key (kemungkinan ENCRYPTION_SECRET berubah, set ulang di Profil)",
        500,
      );
    }
  }
  if (CRM_CONFIG.FALLBACK_TOKEN) return CRM_CONFIG.FALLBACK_TOKEN;
  throw new CrmKeyError(
    "MISSING_CRM_KEY",
    "API key CRM belum diatur. Buka halaman Profil untuk mengisinya.",
  );
}

// PHP SmartJMP sering emit <script>…</script> sebelum JSON → strip lalu extract objek.
export function parseCrmResponse(
  raw: unknown,
): { Status?: string; [k: string]: unknown } | null {
  if (raw && typeof raw === "object") return raw as { Status?: string };
  if (typeof raw !== "string") return null;
  const stripped = raw.replace(/<script\b[\s\S]*?<\/script>/gi, "").trim();
  const match = stripped.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

// Account list (Select2) bisa diawali <script>; kembalikan [{id,text}].
export function parseAccountListResponse(
  raw: unknown,
): { id: number; text: string }[] {
  let data: unknown = raw;
  if (typeof raw === "string") {
    const stripped = raw.replace(/<script\b[\s\S]*?<\/script>/gi, "").trim();
    const match = stripped.match(/\[[\s\S]*\]/);
    if (!match) return [];
    try {
      data = JSON.parse(match[0]);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(data)) return [];
  return data
    .map((o) => ({ id: Number((o as { id?: unknown }).id), text: String((o as { text?: unknown }).text ?? "") }))
    .filter((o) => Number.isFinite(o.id) && o.text);
}

// Hapus karakter 4-byte (emoji) agar kompatibel kolom MySQL utf8 (bukan utf8mb4).
export function stripEmoji(str: string): string {
  return Array.from(str)
    .filter((ch) => (ch.codePointAt(0) ?? 0) <= 0xffff)
    .join("")
    .trim();
}

// Translasi placeholder media ke label CRM. Pertahankan caption bila ada.
export function formatMessageContent(type: string, text: string | null): string {
  const caption = (text ?? "").trim();
  switch (type) {
    case "IMAGE":
      return caption ? `[Foto] ${caption}` : "[Foto]";
    case "VIDEO":
      return caption ? `[Video] ${caption}` : "[Video]";
    case "AUDIO":
      return "[Audio]";
    case "DOCUMENT":
      return caption ? `[Dokumen] ${caption}` : "[Dokumen]";
    case "STICKER":
      return "[Stiker]";
    default:
      return caption;
  }
}
