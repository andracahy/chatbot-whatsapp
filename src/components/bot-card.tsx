"use client";

import { ROLE_LABELS, type BotView } from "@/lib/types";
import { StatusBadge } from "@/components/status-badge";

interface BotCardProps {
  bot: BotView;
  busy: boolean;
  onShowQr: (bot: BotView) => void;
  onReconnect: (bot: BotView) => void;
  onDelete: (bot: BotView) => void;
}

export function BotCard({
  bot,
  busy,
  onShowQr,
  onReconnect,
  onDelete,
}: BotCardProps) {
  const needsScan = bot.status === "LOGGED_OUT" || bot.status === "DISCONNECTED";

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="font-semibold text-zinc-900">{bot.name}</h3>
          <p className="text-xs text-zinc-500">{ROLE_LABELS[bot.role]}</p>
        </div>
        <StatusBadge status={bot.status} />
      </div>

      <p className="text-sm text-zinc-600">
        {bot.phoneNumber ? `+${bot.phoneNumber}` : "Belum tertaut"}
      </p>

      <div className="flex flex-wrap gap-2">
        {bot.status === "QR" && (
          <button
            onClick={() => onShowQr(bot)}
            className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-600"
          >
            Lihat QR
          </button>
        )}
        {needsScan && (
          <button
            onClick={() => onReconnect(bot)}
            disabled={busy}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            Hubungkan
          </button>
        )}
        <button
          onClick={() => onDelete(bot)}
          disabled={busy}
          className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
        >
          Hapus
        </button>
      </div>
    </div>
  );
}
