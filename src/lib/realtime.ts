import type { Server as SocketIOServer } from "socket.io";
import type { BotStatus } from "@prisma/client";
import type { ConversationView, MessageView } from "@/lib/types";

// Alert SLA (warning/breach) dari monitor loop → dashboard.
export interface SlaAlertPayload {
  tier: "warning" | "breach";
  conversationId: string;
  botId: string;
}

// Abstraksi emitter realtime supaya BotManager tidak terikat ke Socket.IO.
export interface RealtimeEmitter {
  emitQr(botId: string, qrDataUrl: string): void;
  emitStatus(botId: string, status: BotStatus): void;
  emitMessage(conversation: ConversationView, message: MessageView): void;
  emitSlaAlert(payload: SlaAlertPayload): void;
}

// Holder io di globalThis (konsisten lintas custom server + API routes).
const g = globalThis as unknown as { io?: SocketIOServer };

export function setIo(io: SocketIOServer): void {
  g.io = io;
}

export function getIo(): SocketIOServer | undefined {
  return g.io;
}

// Siarkan pesan yang BERUBAH (edit/revoke) ke dashboard. Dipakai dari API route
// (operator edit/hapus) maupun custom server (echo edit/revoke dari customer).
export function emitMessageUpdate(botId: string, message: MessageView): void {
  const io = g.io;
  if (!io) return;
  io.to("admin").to(`bot:${botId}`).emit("message:update", { message });
}

// Payload reaksi emoji baru/berubah/dihapus. emoji="" berarti reaksi dicabut.
export interface ReactionUpdatePayload {
  messageId: string;
  senderJid: string;
  emoji: string;
}

// Siarkan perubahan reaksi ke dashboard (tanpa re-fetch seluruh pesan).
export function emitReactionUpdate(
  botId: string,
  payload: ReactionUpdatePayload,
): void {
  const io = g.io;
  if (!io) return;
  io.to("admin").to(`bot:${botId}`).emit("reaction:update", payload);
}

// Room per-bot: admin masuk room "admin" (semua bot), operator masuk
// "bot:{botId}" untuk tiap bot yang diizinkan. Emit ke keduanya agar
// admin dan operator yang tepat sama-sama menerima event.
function botRoom(botId: string): string {
  return `bot:${botId}`;
}

export function createSocketEmitter(io: SocketIOServer): RealtimeEmitter {
  return {
    emitQr(botId, qrDataUrl) {
      io.to("admin").to(botRoom(botId)).emit("bot:qr", { botId, qrDataUrl });
    },
    emitStatus(botId, status) {
      io.to("admin").to(botRoom(botId)).emit("bot:status", { botId, status });
    },
    emitMessage(conversation, message) {
      const room = botRoom(conversation.botId);
      io.to("admin").to(room).emit("conversation:upsert", { conversation });
      io.to("admin").to(room).emit("message:new", { message });
    },
    emitSlaAlert(payload) {
      io.to("admin").to(botRoom(payload.botId)).emit("sla:alert", payload);
    },
  };
}
