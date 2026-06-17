import type {
  BotRole,
  BotStatus,
  Conversation,
  ConversationType,
  Message,
  MessageDirection,
  MessageType,
} from "@prisma/client";

// DTO bot yang dikirim ke client (subset aman, tanpa session/keys).
export interface BotView {
  id: string;
  name: string;
  role: BotRole;
  phoneNumber: string | null;
  status: BotStatus;
  createdAt: string;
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
  type: ConversationType;
  name: string | null;
  lastMessageAt: string | null;
  lastMessageText: string | null;
}

export interface MessageView {
  id: string;
  conversationId: string;
  direction: MessageDirection;
  fromMe: boolean;
  senderName: string | null;
  type: MessageType;
  text: string | null;
  hasMedia: boolean; // file media diunduh? url = /api/media/{id}
  mediaMime: string | null;
  mediaName: string | null;
  timestamp: string;
}

export function toConversationView(c: Conversation): ConversationView {
  return {
    id: c.id,
    botId: c.botId,
    remoteJid: c.remoteJid,
    type: c.type,
    name: c.name,
    lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
    lastMessageText: c.lastMessageText,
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
    hasMedia: m.mediaPath !== null,
    mediaMime: m.mediaMime,
    mediaName: m.mediaName,
    timestamp: m.timestamp.toISOString(),
  };
}
