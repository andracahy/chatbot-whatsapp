import type {
  Conversation,
  ConversationType,
  Message,
  MessageDirection,
  MessageType,
} from "@prisma/client";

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
