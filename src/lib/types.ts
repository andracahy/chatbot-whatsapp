import type {
  Bot,
  BotAiConfig,
  BotRole,
  BotStatus,
  Conversation,
  ConversationType,
  Message,
  MessageDirection,
  MessageType,
} from "@prisma/client";

// Jam kerja (lihat lib/ai/working-hours.ts). Disimpan di Bot.workingHours.
export interface DayScheduleConfig {
  open: string; // "HH:MM"
  close: string; // "HH:MM"
}
export interface WorkingHoursConfig {
  enabled: boolean;
  timezone?: string;
  days?: Record<string, DayScheduleConfig | null>;
  closedMessage?: string;
}

export interface BotAiView {
  enabled: boolean;
  provider: string;
  model: string | null;
  systemPrompt: string | null;
  temperature: number;
}

// DTO bot yang dikirim ke client (subset aman, tanpa session/keys).
export interface BotView {
  id: string;
  name: string;
  role: BotRole;
  phoneNumber: string | null;
  status: BotStatus;
  groupMentionEnabled: boolean;
  workingHours: WorkingHoursConfig | null;
  ai: BotAiView;
  createdAt: string;
}

const DEFAULT_AI: BotAiView = {
  enabled: false,
  provider: "openwebui",
  model: null,
  systemPrompt: null,
  temperature: 0.7,
};

export function toBotView(
  bot: Bot & { aiConfig?: BotAiConfig | null },
): BotView {
  return {
    id: bot.id,
    name: bot.name,
    role: bot.role,
    phoneNumber: bot.phoneNumber,
    status: bot.status,
    groupMentionEnabled: bot.groupMentionEnabled,
    workingHours: (bot.workingHours as WorkingHoursConfig | null) ?? null,
    ai: bot.aiConfig
      ? {
          enabled: bot.aiConfig.enabled,
          provider: bot.aiConfig.provider,
          model: bot.aiConfig.model,
          systemPrompt: bot.aiConfig.systemPrompt,
          temperature: bot.aiConfig.temperature,
        }
      : DEFAULT_AI,
    createdAt: bot.createdAt.toISOString(),
  };
}

export const ROLE_LABELS: Record<BotRole, string> = {
  SALES: "Sales",
  SUPPORT: "Support",
  ADMIN: "Admin",
  SALES_INTERNAL: "Sales Internal",
};

export const STATUS_LABELS: Record<BotStatus, string> = {
  DISCONNECTED: "Terputus",
  CONNECTING: "Menghubungkan",
  QR: "Menunggu Scan",
  CONNECTED: "Terhubung",
  LOGGED_OUT: "Logout",
};

// === Chat / percakapan ===

export interface ConversationView {
  id: string;
  botId: string;
  remoteJid: string;
  phoneNumber: string | null; // nomor PN hasil resolve dari LID (display)
  type: ConversationType;
  name: string | null;
  lastMessageAt: string | null;
  lastMessageText: string | null;
  lastMessageSender: string | null; // grup: nama pengirim pesan terakhir
  avatarUrl: string | null; // foto profil ter-cache (null = pakai inisial/ikon)
  takenOver: boolean;
  blocked: boolean; // AI diblokir (di blacklist) untuk nomor ini
  blockScope: "GLOBAL" | "PER_BOT" | null; // cakupan blokir efektif
  unreadCount: number;
}

export interface MessageView {
  id: string;
  conversationId: string;
  direction: MessageDirection;
  fromMe: boolean;
  senderName: string | null;
  type: MessageType;
  text: string | null;
  quotedText: string | null; // preview pesan yang dibalas (reply)
  quotedSender: string | null; // nama pengirim pesan yang dibalas
  hasMedia: boolean; // file media diunduh? url = /api/media/{id}
  mediaMime: string | null;
  mediaName: string | null;
  editedAt: string | null;
  revoked: boolean;
  timestamp: string;
}

// `blockScope` dihitung di pemanggil (butuh query AccessControl). Default null agar
// mapper tetap murni/sinkron; list/search/page mengisinya via buildBlockedChecker.
export function toConversationView(
  c: Conversation,
  blockScope: "GLOBAL" | "PER_BOT" | null = null,
): ConversationView {
  return {
    id: c.id,
    botId: c.botId,
    remoteJid: c.remoteJid,
    phoneNumber: c.phoneNumber,
    type: c.type,
    name: c.name,
    lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
    lastMessageText: c.lastMessageText,
    lastMessageSender: c.lastMessageSender,
    // Selalu tunjuk endpoint (fetch on-demand bila belum ada). `v` = cache-bust
    // saat foto diperbarui. img onError → fallback inisial/ikon di UI.
    avatarUrl: `/api/conversations/${c.id}/avatar?v=${c.avatarUpdatedAt?.getTime() ?? 0}`,
    takenOver: c.takenOver,
    blocked: blockScope !== null,
    blockScope,
    unreadCount: c.unreadCount,
  };
}

export function toMessageView(m: Message): MessageView {
  return {
    id: m.id,
    conversationId: m.conversationId,
    direction: m.direction,
    fromMe: m.fromMe,
    senderName: m.senderName,
    type: m.type,
    text: m.text,
    quotedText: m.quotedText,
    quotedSender: m.quotedSender,
    hasMedia: m.mediaPath !== null,
    mediaMime: m.mediaMime,
    mediaName: m.mediaName,
    editedAt: m.editedAt?.toISOString() ?? null,
    revoked: m.revoked,
    timestamp: m.timestamp.toISOString(),
  };
}

// === SLA pending (live "Belum Dibalas") ===

export type SlaTier = "ok" | "warning" | "breach";

// Satu entri antrian "Belum Dibalas". `elapsedMs` DIHITUNG DI SERVER dengan
// jam-kerja (sama seperti monitor). `ticking` = bot sedang dalam jam kerja →
// client boleh menambah delta wall-clock per detik (counter naik live). Di luar
// jam kerja `ticking=false` → counter beku, tak divergen dari mesin SLA.
export interface SlaPendingItem {
  conversationId: string;
  botId: string;
  remoteJid: string;
  name: string | null;
  lastText: string | null;
  inboundAt: string; // ISO
  elapsedMs: number; // jam-kerja, saat di-snapshot server
  ticking: boolean;
}

// Satu entri "Sedang Chat": percakapan aktif (≤1 jam) yang TIDAK sedang menunggu
// dibalas (bukan di pending) & tidak di-blacklist. Client hitung "x menit lalu".
export interface SlaActiveItem {
  conversationId: string;
  botId: string;
  remoteJid: string;
  name: string | null;
  lastText: string | null;
  lastMessageAt: string; // ISO
}
