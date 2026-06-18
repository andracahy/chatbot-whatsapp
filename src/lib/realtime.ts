import type { Server as SocketIOServer } from "socket.io";
import type { BotStatus } from "@prisma/client";
import type { ConversationView, MessageView } from "@/lib/types";

// Alert SLA (warning/breach) dari monitor loop → dashboard. Hanya sinyal
// invalidasi: dashboard refetch /api/sla/pending (yang sudah RBAC-filtered).
// Sengaja TANPA PII (nama/nomor/teks) supaya broadcast global tak membocorkan
// data lintas-bot ke klien yang tak berhak. Filter per-bot lewat room = TODO.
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
    emitSlaAlert(payload) {
      io.emit("sla:alert", payload);
    },
  };
}
