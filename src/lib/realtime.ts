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
