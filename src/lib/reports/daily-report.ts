import { prisma } from "@/lib/db";
import { normalizeIdentifier } from "@/lib/ai/access-control";

// Laporan harian chat untuk integrasi eksternal (N8N → Excel/Spreadsheet).
// Port dari project lama (chatbot/.../daily-report.service.ts) ke Prisma/Message.
// Output per baris: 1 pesan user + 1 balasan bot/operator (pairing sequential).
// Bedakan AI vs Operator via Message.metadata.source === "operator" (di-tag saat
// operator balas dari dashboard). Exclude grup + nomor "Abaikan" SLA (SlaExclusion).

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Satu baris laporan — cocok untuk N8N Spreadsheet node. */
export interface DailyReportRow {
  tanggal: string;
  noWhatsapp: string;
  namaKontak: string;
  botName: string;
  userMessage: string;
  botReply: string;
  takeover: string;
  penyesuaian: string;
}

export interface DailyReportMeta {
  date: string;
  botId: string | null;
  botName: string | null;
  totalRows: number;
  totalConversations: number;
  generatedAt: string;
}

const MEDIA_LABEL: Record<string, string> = {
  IMAGE: "[Gambar]",
  VIDEO: "[Video]",
  AUDIO: "[Audio]",
  DOCUMENT: "[Dokumen]",
  STICKER: "[Stiker]",
  OTHER: "[Media]",
};

function getWibDayBoundary(dateStr: string): { start: Date; end: Date } {
  const [year, month, day] = dateStr.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day) - WIB_OFFSET_MS);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
  return { start, end };
}

function formatDateWib(date: Date): string {
  const wib = new Date(date.getTime() + WIB_OFFSET_MS);
  return `${wib.getUTCDate()}-${wib.getUTCMonth() + 1}-${wib.getUTCFullYear()}`;
}

function extractPhoneFromJid(jid: string): string {
  return jid.replace(/@(s\.whatsapp\.net|lid|g\.us)$/, "");
}

function formatContent(type: string, text: string | null): string {
  if (type === "TEXT") return text ?? "";
  return `${MEDIA_LABEL[type] ?? `[${type}]`} ${text ?? ""}`.trim();
}

interface MsgRow {
  direction: "INBOUND" | "OUTBOUND";
  type: string;
  text: string | null;
  timestamp: Date;
  metadata: unknown;
}

function isOperatorMsg(m: MsgRow): boolean {
  return (
    typeof m.metadata === "object" &&
    m.metadata !== null &&
    (m.metadata as { source?: string }).source === "operator"
  );
}

// Pasangkan pesan user (INBOUND) dengan balasan (OUTBOUND) secara sequential.
// Operator (metadata.source) → kolom takeover; selain itu → botReply.
function pairMessages(
  messages: MsgRow[],
): Array<{ userMessage: string; botReply: string; takeover: string; timestamp: Date }> {
  const pairs: Array<{ userMessage: string; botReply: string; takeover: string; timestamp: Date }> = [];
  let i = 0;
  while (i < messages.length) {
    const msg = messages[i];
    if (msg.direction === "INBOUND") {
      const userContent = formatContent(msg.type, msg.text);
      const next = i + 1 < messages.length ? messages[i + 1] : null;
      if (next && next.direction === "OUTBOUND") {
        const reply = formatContent(next.type, next.text);
        if (isOperatorMsg(next)) {
          pairs.push({ userMessage: userContent, botReply: "", takeover: reply, timestamp: msg.timestamp });
        } else {
          pairs.push({ userMessage: userContent, botReply: reply, takeover: "-", timestamp: msg.timestamp });
        }
        i += 2;
      } else {
        pairs.push({ userMessage: userContent, botReply: "", takeover: "-", timestamp: msg.timestamp });
        i += 1;
      }
    } else {
      // Balasan tanpa pesan user mendahului.
      const reply = formatContent(msg.type, msg.text);
      const op = isOperatorMsg(msg);
      pairs.push({
        userMessage: "",
        botReply: op ? "" : reply,
        takeover: op ? reply : "-",
        timestamp: msg.timestamp,
      });
      i += 1;
    }
  }
  return pairs;
}

// Set identifier nomor yang di-"Abaikan" SLA (global + per-bot). Sama dengan
// logika tracker (scope GLOBAL/PER_BOT), tapi query langsung (read-only).
async function getExclusionSets(): Promise<{ global: Set<string>; perBot: Map<string, Set<string>> }> {
  const rows = await prisma.slaExclusion
    .findMany({ select: { identifier: true, scope: true, botId: true } })
    .catch(() => []);
  const global = new Set<string>();
  const perBot = new Map<string, Set<string>>();
  for (const r of rows) {
    if (r.scope === "PER_BOT" && r.botId) {
      const s = perBot.get(r.botId) ?? new Set<string>();
      s.add(r.identifier);
      perBot.set(r.botId, s);
    } else {
      global.add(r.identifier);
    }
  }
  return { global, perBot };
}

// Normalisasi nama bot agar pencocokan tahan-banting: buang spasi pinggir,
// rapikan spasi ganda jadi tunggal, samakan huruf besar/kecil. "Sales  Bandung"
// dan "sales bandung" → identik.
function normalizeBotName(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Resolusi nama bot → botId (case-insensitive, spasi-toleran) untuk param API.
 * Nama bot TIDAK unik di schema → kembalikan error bila kembar (jangan diam-diam
 * ambil yang pertama). Sukses: `{ botId }`. Gagal: `{ error, status, candidates? }`.
 */
export async function resolveBotIdByName(
  rawName: string,
): Promise<{ botId: string } | { error: string; status: number; candidates?: string[] }> {
  const target = normalizeBotName(rawName);
  if (!target) return { error: "Nama bot kosong", status: 400 };

  const bots = await prisma.bot.findMany({ select: { id: true, name: true } });
  const matches = bots.filter((b) => normalizeBotName(b.name) === target);

  if (matches.length === 0) {
    return { error: `Bot dengan nama "${rawName}" tidak ditemukan`, status: 404 };
  }
  if (matches.length > 1) {
    return {
      error: `Nama "${rawName}" cocok ke ${matches.length} bot. Pakai botId untuk membedakan.`,
      status: 409,
      candidates: matches.map((m) => m.id),
    };
  }
  return { botId: matches[0].id };
}

/** Generate laporan harian. dateStr=YYYY-MM-DD (default hari ini WIB), botId opsional. */
export async function generateDailyReport(
  dateStr?: string,
  botId?: string,
): Promise<{ data: DailyReportRow[]; meta: DailyReportMeta }> {
  const todayWib = new Date(Date.now() + WIB_OFFSET_MS);
  const effectiveDate = dateStr || todayWib.toISOString().slice(0, 10);
  const { start, end } = getWibDayBoundary(effectiveDate);

  const messages = await prisma.message.findMany({
    where: {
      timestamp: { gte: start, lte: end },
      ...(botId ? { botId } : {}),
    },
    select: {
      botId: true,
      conversationId: true,
      direction: true,
      type: true,
      text: true,
      timestamp: true,
      metadata: true,
      conversation: {
        select: { remoteJid: true, phoneNumber: true, name: true, type: true },
      },
    },
    orderBy: [{ conversationId: "asc" }, { timestamp: "asc" }],
  });

  const botRows = await prisma.bot.findMany({ select: { id: true, name: true } });
  const botNameMap = new Map(botRows.map((b) => [b.id, b.name]));
  const reportBotName = botId ? (botNameMap.get(botId) ?? null) : null;

  if (messages.length === 0) {
    return {
      data: [],
      meta: {
        date: effectiveDate, botId: botId || null, botName: reportBotName,
        totalRows: 0, totalConversations: 0, generatedAt: new Date().toISOString(),
      },
    };
  }

  const { global, perBot } = await getExclusionSets();
  const isExcluded = (bId: string, jid: string, phone: string | null): boolean => {
    const ids = [normalizeIdentifier(jid), phone ? normalizeIdentifier(phone) : ""].filter(Boolean);
    return ids.some((id) => global.has(id) || (perBot.get(bId)?.has(id) ?? false));
  };

  // Kelompokkan per percakapan (urutan timestamp sudah dijamin orderBy).
  const grouped = new Map<string, typeof messages>();
  for (const m of messages) {
    const arr = grouped.get(m.conversationId) ?? [];
    arr.push(m);
    grouped.set(m.conversationId, arr);
  }

  const rowsWithMeta: Array<DailyReportRow & { _ts: number; _bot: string }> = [];
  let reportedConversations = 0;

  for (const msgs of grouped.values()) {
    const conv = msgs[0].conversation;
    if (!conv) continue;
    const jid = conv.remoteJid;
    if (conv.type === "GROUP" || jid.endsWith("@g.us")) continue; // buang grup
    if (isExcluded(msgs[0].botId, jid, conv.phoneNumber)) continue; // buang "Abaikan" SLA
    reportedConversations++;

    const phone = conv.phoneNumber || extractPhoneFromJid(jid);
    const botName = botNameMap.get(msgs[0].botId) ?? "Unknown Bot";
    const nama = conv.name || phone;

    for (const p of pairMessages(msgs as MsgRow[])) {
      rowsWithMeta.push({
        tanggal: formatDateWib(p.timestamp),
        noWhatsapp: phone,
        namaKontak: nama,
        botName,
        userMessage: p.userMessage,
        botReply: p.botReply,
        takeover: p.takeover,
        penyesuaian: "",
        _ts: p.timestamp.getTime(),
        _bot: botName,
      });
    }
  }

  // Sort: botName (asc) lalu waktu (asc) — sama dengan report lama.
  rowsWithMeta.sort((a, b) => a._bot.localeCompare(b._bot) || a._ts - b._ts);
  const data: DailyReportRow[] = rowsWithMeta.map(({ _ts, _bot, ...row }) => row);

  return {
    data,
    meta: {
      date: effectiveDate, botId: botId || null, botName: reportBotName,
      totalRows: data.length, totalConversations: reportedConversations,
      generatedAt: new Date().toISOString(),
    },
  };
}
