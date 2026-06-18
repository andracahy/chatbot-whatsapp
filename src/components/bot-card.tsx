"use client";

import { ROLE_LABELS, type BotView } from "@/lib/types";
import { StatusBadge } from "@/components/status-badge";

interface BotCardProps {
  bot: BotView;
  busy: boolean;
  onShowQr: (bot: BotView) => void;
  onReconnect: (bot: BotView) => void;
  onSettings: (bot: BotView) => void;
  onDelete: (bot: BotView) => void;
}

export function BotCard({
  bot,
  busy,
  onShowQr,
  onReconnect,
  onSettings,
  onDelete,
}: BotCardProps) {
  const needsScan = bot.status === "LOGGED_OUT" || bot.status === "DISCONNECTED";

  return (
    <div className="card group flex flex-col gap-4 p-5 transition hover:border-line-strong hover:shadow-[0_8px_30px_-12px_rgba(0,0,0,0.6)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-sm font-semibold text-brand ring-1 ring-line">
            {bot.name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h3 className="truncate font-semibold text-ink">{bot.name}</h3>
            <p className="text-xs text-muted">{ROLE_LABELS[bot.role]}</p>
          </div>
        </div>
        <StatusBadge status={bot.status} />
      </div>

      <div className="flex items-center gap-2">
        <p className="font-mono text-sm text-muted">
          {bot.phoneNumber ? `+${bot.phoneNumber}` : "Belum tertaut"}
        </p>
        {bot.ai.enabled && (
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" /> AI aktif
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        {bot.status === "QR" && (
          <button
            onClick={() => onShowQr(bot)}
            className="inline-flex items-center justify-center rounded-xl bg-warn-soft px-3 py-1.5 text-xs font-medium text-warn transition hover:brightness-125"
          >
            Lihat QR
          </button>
        )}
        {needsScan && (
          <button
            onClick={() => onReconnect(bot)}
            disabled={busy}
            className="inline-flex items-center justify-center rounded-xl bg-brand px-3 py-1.5 text-xs font-semibold text-brand-ink transition hover:bg-brand-strong disabled:opacity-50"
          >
            Hubungkan
          </button>
        )}
        <button
          onClick={() => onSettings(bot)}
          className="inline-flex items-center justify-center rounded-xl border border-line px-3 py-1.5 text-xs font-medium text-muted transition hover:border-line-strong hover:bg-surface-2 hover:text-ink"
        >
          Pengaturan
        </button>
        <button
          onClick={() => onDelete(bot)}
          disabled={busy}
          className="inline-flex items-center justify-center rounded-xl border border-danger/25 px-3 py-1.5 text-xs font-medium text-danger transition hover:bg-danger-soft disabled:opacity-50"
        >
          Hapus
        </button>
      </div>
    </div>
  );
}
