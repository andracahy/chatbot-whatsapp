"use client";

import { useEffect, useRef } from "react";
import { io, type Socket } from "socket.io-client";
import type { BotStatus } from "@prisma/client";
import type { ConversationView, MessageView } from "@/lib/types";

interface SocketHandlers {
  onQr?: (botId: string, qrDataUrl: string) => void;
  onStatus?: (botId: string, status: BotStatus) => void;
  onMessage?: (message: MessageView) => void;
  onConversation?: (conversation: ConversationView) => void;
}

// Koneksi Socket.IO ke custom server (same origin). Push QR, status, & chat.
export function useSocket(handlers: SocketHandlers) {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const socket: Socket = io({ path: "/socket.io" });

    socket.on("bot:qr", (p: { botId: string; qrDataUrl: string }) =>
      ref.current.onQr?.(p.botId, p.qrDataUrl),
    );
    socket.on("bot:status", (p: { botId: string; status: BotStatus }) =>
      ref.current.onStatus?.(p.botId, p.status),
    );
    socket.on("message:new", (p: { message: MessageView }) =>
      ref.current.onMessage?.(p.message),
    );
    socket.on("conversation:upsert", (p: { conversation: ConversationView }) =>
      ref.current.onConversation?.(p.conversation),
    );

    return () => {
      socket.disconnect();
    };
  }, []);
}
