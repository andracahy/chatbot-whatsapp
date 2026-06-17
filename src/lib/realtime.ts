import type { Server as SocketIOServer } from "socket.io";
import type { BotStatus } from "@prisma/client";
import type { ConversationView, MessageView } from "@/lib/types";

// Abstraksi emitter realtime supaya BotManager tidak terikat ke Socket.IO.
export interface RealtimeEmitter {
  emitQr(botId: string, qrDataUrl: string): void;
  emitStatus(botId: string, status: BotStatus): void;
  emitMessage(conversation: ConversationView, message: MessageView): void;
}

// Holder io di globalThis (konsisten lintas custom server + API routes).
const g = globalThis as unknown as { io?: SocketIOServer };

export function setIo(io: SocketIOServer): void {
  g.io = io;
}

export function getIo(): SocketIOServer | undefined {
  return g.io;
}

// Emitter berbasis Socket.IO. MVP single-admin: broadcast global, payload
// memuat botId/conversationId sehingga frontend bisa filter sesuai halaman.
export function createSocketEmitter(io: SocketIOServer): RealtimeEmitter {
  return {
    emitQr(botId, qrDataUrl) {
      io.emit("bot:qr", { botId, qrDataUrl });
    },
    emitStatus(botId, status) {
      io.emit("bot:status", { botId, status });
    },
    emitMessage(conversation, message) {
      // Update daftar percakapan + thread aktif secara realtime.
      io.emit("conversation:upsert", { conversation });
      io.emit("message:new", { message });
    },
  };
}
