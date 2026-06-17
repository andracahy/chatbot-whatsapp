"use client";

import { useEffect, useRef } from "react";
import { io, type Socket } from "socket.io-client";
import type { BotStatus } from "@prisma/client";

interface SocketHandlers {
  onQr?: (botId: string, qrDataUrl: string) => void;
  onStatus?: (botId: string, status: BotStatus) => void;
}

// Koneksi Socket.IO ke custom server (same origin). Push QR & status realtime.
export function useSocket(handlers: SocketHandlers) {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const socket: Socket = io({ path: "/socket.io" });

    socket.on(
      "bot:qr",
      (p: { botId: string; qrDataUrl: string }) =>
        ref.current.onQr?.(p.botId, p.qrDataUrl),
    );
    socket.on(
      "bot:status",
      (p: { botId: string; status: BotStatus }) =>
        ref.current.onStatus?.(p.botId, p.status),
    );

    return () => {
      socket.disconnect();
    };
  }, []);
}
