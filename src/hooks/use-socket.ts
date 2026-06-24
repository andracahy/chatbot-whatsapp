"use client";

import { useEffect, useRef } from "react";
import { io, type Socket } from "socket.io-client";
import type { BotStatus } from "@prisma/client";
import type { ConversationView, MessageView } from "@/lib/types";
import type { SlaAlertPayload, ReactionUpdatePayload } from "@/lib/realtime";

interface SocketHandlers {
  onQr?: (botId: string, qrDataUrl: string) => void;
  onStatus?: (botId: string, status: BotStatus) => void;
  onMessage?: (message: MessageView) => void;
  /** Pesan diedit/ditarik (edit/revoke) — ganti pesan lama di state. */
  onMessageUpdate?: (message: MessageView) => void;
  onConversation?: (conversation: ConversationView) => void;
  onSlaAlert?: (payload: SlaAlertPayload) => void;
  /** Reaksi emoji masuk/berubah/dicabut. */
  onReactionUpdate?: (payload: ReactionUpdatePayload) => void;
  /** Status koneksi socket — untuk indikator "live" di dashboard. */
  onConnectionChange?: (connected: boolean) => void;
}

// Koneksi Socket.IO ke custom server (same origin). Push QR, status, & chat.
export function useSocket(handlers: SocketHandlers) {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const socket: Socket = io({ path: "/socket.io" });

    ref.current.onConnectionChange?.(socket.connected);
    socket.on("connect", () => ref.current.onConnectionChange?.(true));
    socket.on("disconnect", () => ref.current.onConnectionChange?.(false));

    socket.on("bot:qr", (p: { botId: string; qrDataUrl: string }) =>
      ref.current.onQr?.(p.botId, p.qrDataUrl),
    );
    socket.on("bot:status", (p: { botId: string; status: BotStatus }) =>
      ref.current.onStatus?.(p.botId, p.status),
    );
    socket.on("message:new", (p: { message: MessageView }) =>
      ref.current.onMessage?.(p.message),
    );
    socket.on("message:update", (p: { message: MessageView }) =>
      ref.current.onMessageUpdate?.(p.message),
    );
    socket.on("conversation:upsert", (p: { conversation: ConversationView }) =>
      ref.current.onConversation?.(p.conversation),
    );
    socket.on("sla:alert", (p: SlaAlertPayload) =>
      ref.current.onSlaAlert?.(p),
    );
    socket.on("reaction:update", (p: ReactionUpdatePayload) =>
      ref.current.onReactionUpdate?.(p),
    );

    return () => {
      socket.disconnect();
    };
  }, []);
}
