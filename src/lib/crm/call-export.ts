import fs from "fs";
import path from "path";
import { prisma } from "@/lib/db";
import { MEDIA_DIR } from "@/lib/baileys/media";
import {
  CRM_CONFIG,
  CrmKeyError,
  SMARTJMP_ENDPOINTS,
  formatMessageContent,
  parseCrmResponse,
  resolveUserCrmToken,
  smartjmpBaseUrl,
  stripEmoji,
  type CallPurpose,
  type CallType,
} from "@/lib/crm/config";

export interface ExportToCrmCallParams {
  conversationId: string;
  callType: CallType;
  subject: string;
  callPurpose: CallPurpose;
  userId: string;
  messageIds?: string[]; // mode SINGLE
  dateFilter?: { from: Date; to: Date }; // mode RANGE (bulk per-hari)
  idRelated?: number | null; // CRM Account Id (dari dropdown)
}

export interface ExportToCrmCallResult {
  success: boolean;
  message?: string;
  attachedImages?: number;
  error?: string;
  errorCode?: string;
  detail?: unknown;
  status: number;
}

const TIME_FMT = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Asia/Jakarta",
});

/**
 * Export pesan-pesan satu percakapan menjadi 1 record CRM Call di SmartJMP.
 * Tidak pernah throw untuk error operasional — kembalikan {success:false, ...}.
 */
export async function exportConversationToCrmCall(
  params: ExportToCrmCallParams,
): Promise<ExportToCrmCallResult> {
  const { conversationId, callType, subject, callPurpose, userId, messageIds, dateFilter, idRelated } = params;

  // 1) Token CRM user (atau fallback) — bisa lempar CrmKeyError.
  let token: string;
  try {
    token = await resolveUserCrmToken(userId);
  } catch (err) {
    if (err instanceof CrmKeyError) {
      return { success: false, error: err.message, errorCode: err.code, status: err.status };
    }
    throw err;
  }

  // 2) Ambil percakapan + pesan.
  const conv = await prisma.conversation.findUnique({ where: { id: conversationId } });
  if (!conv) return { success: false, error: "Percakapan tidak ditemukan", status: 404 };

  const where: Record<string, unknown> = { conversationId };
  if (messageIds && messageIds.length > 0) {
    where.id = { in: messageIds };
  } else if (dateFilter) {
    where.timestamp = { gte: dateFilter.from, lte: dateFilter.to };
  } else {
    return { success: false, error: "messageIds atau dateFilter wajib diisi", status: 400 };
  }

  const messages = await prisma.message.findMany({
    where,
    orderBy: { timestamp: "asc" },
    select: {
      fromMe: true, senderName: true, type: true, text: true,
      mediaPath: true, mediaMime: true, timestamp: true,
    },
  });
  if (messages.length === 0) {
    return { success: false, error: "Tidak ada pesan yang ditemukan", status: 404 };
  }

  // 3) Keterangan: timeline [HH:mm] Pengirim: isi (tanpa emoji).
  const keterangan = messages
    .map((m) => {
      const waktu = TIME_FMT.format(m.timestamp);
      const pengirim = m.fromMe ? "Bot" : m.senderName || "Customer";
      const isi = stripEmoji(formatMessageContent(m.type, m.text));
      return `[${waktu}] ${pengirim}: ${isi}`;
    })
    .join("\n");

  // 4) Nama & nomor customer.
  const lastCustomer = messages.find((m) => !m.fromMe && m.senderName);
  const namaAccount = conv.name || lastCustomer?.senderName || conv.phoneNumber || conv.remoteJid.split("@")[0];
  const nomorWA = conv.phoneNumber || (conv.remoteJid.includes("@s.whatsapp.net") ? conv.remoteJid.split("@")[0] : "-");

  // 5) Multipart form data.
  const form = new FormData();
  form.append("submit_simpan", "iya");
  form.append("Call_Type", callType);
  form.append("Call_Purpose", callPurpose);
  form.append("Call_Source", "WA");
  form.append("Subject", subject);
  form.append("Keterangan", keterangan);
  form.append("Nama_Account", namaAccount);
  form.append("No_WA", nomorWA);
  if (process.env.CRM_ORGANISASI_KODE) form.append("Organisasi_Kode", process.env.CRM_ORGANISASI_KODE);
  form.append("Related_To", "Account");
  if (idRelated) form.append("Id_Related", String(idRelated));

  // 6) Lampirkan foto (max N, mime jpeg/png, baca dari MEDIA_DIR).
  let attached = 0;
  for (const m of messages) {
    if (attached >= CRM_CONFIG.MAX_ATTACHMENT_IMAGES) break;
    if (m.type !== "IMAGE" || !m.mediaPath) continue;
    const mime = m.mediaMime || "image/jpeg";
    if (!(CRM_CONFIG.ATTACHMENT_ALLOWED_MIME as readonly string[]).includes(mime)) continue;
    const localPath = path.join(MEDIA_DIR, m.mediaPath);
    if (!fs.existsSync(localPath)) continue;
    try {
      const buf = fs.readFileSync(localPath);
      form.append(
        "File_Attachment_Call[]",
        new Blob([buf], { type: mime }),
        path.basename(localPath),
      );
      attached++;
    } catch {
      // skip file rusak
    }
  }

  // 7) POST ke SmartJMP.
  try {
    const resp = await fetch(smartjmpBaseUrl() + SMARTJMP_ENDPOINTS.CRM_CALL_CREATE, {
      method: "POST",
      body: form,
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(CRM_CONFIG.EXPORT_CALL_TIMEOUT_MS),
    });
    const raw = await resp.text();
    const parsed = parseCrmResponse(raw);
    if (parsed?.Status === "Sukses") {
      return {
        success: true,
        message: "CRM Call record berhasil dibuat",
        attachedImages: attached,
        status: 200,
      };
    }
    return {
      success: false,
      error: "CRM mengembalikan response tidak sukses",
      detail: parsed ?? raw.slice(0, 500),
      status: 502,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Gagal konek ke CRM",
      errorCode: "NETWORK_ERROR",
      status: 502,
    };
  }
}
