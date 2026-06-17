"use client";

import Image from "next/image";
import type { BotStatus } from "@prisma/client";

interface QrModalProps {
  botName: string;
  qrDataUrl: string | null;
  status: BotStatus;
  onClose: () => void;
}

// Modal scan QR realtime. QR datang via Socket.IO; saat status CONNECTED
// tampilkan sukses.
export function QrModal({ botName, qrDataUrl, status, onClose }: QrModalProps) {
  const connected = status === "CONNECTED";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl">
        <h2 className="text-lg font-semibold text-zinc-900">{botName}</h2>

        {connected ? (
          <div className="my-8 flex flex-col items-center gap-3">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl text-emerald-600">
              ✓
            </div>
            <p className="font-medium text-emerald-700">Terhubung!</p>
          </div>
        ) : qrDataUrl ? (
          <div className="my-4 flex flex-col items-center gap-3">
            <Image
              src={qrDataUrl}
              alt="QR Code"
              width={256}
              height={256}
              unoptimized
              className="rounded-lg border border-zinc-200"
            />
            <p className="text-sm text-zinc-500">
              Buka WhatsApp → Perangkat Tertaut → Tautkan Perangkat
            </p>
          </div>
        ) : (
          <div className="my-12 flex flex-col items-center gap-3">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-zinc-300 border-t-emerald-600" />
            <p className="text-sm text-zinc-500">Menyiapkan QR...</p>
          </div>
        )}

        <button
          onClick={onClose}
          className="mt-2 w-full rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50"
        >
          {connected ? "Selesai" : "Tutup"}
        </button>
      </div>
    </div>
  );
}
