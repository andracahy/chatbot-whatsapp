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
    <div className="modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="modal-pop card w-full max-w-sm p-6 text-center shadow-2xl">
        <h2 className="text-lg font-semibold text-ink">{botName}</h2>

        {connected ? (
          <div className="my-8 flex flex-col items-center gap-3">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft text-3xl text-brand shadow-[0_0_30px_-6px_var(--color-brand)]">
              ✓
            </div>
            <p className="font-medium text-brand">Terhubung!</p>
          </div>
        ) : qrDataUrl ? (
          <div className="my-5 flex flex-col items-center gap-3">
            <Image
              src={qrDataUrl}
              alt="QR Code"
              width={256}
              height={256}
              unoptimized
              className="rounded-xl border-4 border-white bg-white"
            />
            <p className="text-sm text-muted">
              Buka WhatsApp → Perangkat Tertaut → Tautkan Perangkat
            </p>
          </div>
        ) : (
          <div className="my-12 flex flex-col items-center gap-3">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-brand" />
            <p className="text-sm text-muted">Menyiapkan QR...</p>
          </div>
        )}

        <button
          onClick={onClose}
          className={connected ? "btn-primary w-full" : "btn-ghost w-full"}
        >
          {connected ? "Selesai" : "Tutup"}
        </button>
      </div>
    </div>
  );
}
