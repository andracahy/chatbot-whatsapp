"use client";

import { ROLE_LABELS, type BotView } from "@/lib/types";
import { StatusBadge } from "@/components/status-badge";

interface BotCardProps {
  bot: BotView;
  busy: boolean;
  onShowQr: (bot: BotView) => void;
  onReconnect: (bot: BotView) => void;
  onReset: (bot: BotView) => void;
  onDisconnect: (bot: BotView) => void;
  onLogout: (bot: BotView) => void;
  onSettings: (bot: BotView) => void;
  onDelete: (bot: BotView) => void;
}

const BTN_BASE =
  "inline-flex items-center justify-center rounded-xl px-3 py-1.5 text-xs font-medium transition disabled:opacity-50";

function fmtTime(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleString("id-ID", {
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return null;
  }
}

export function BotCard({
  bot,
  busy,
  onShowQr,
  onReconnect,
  onReset,
  onDisconnect,
  onLogout,
  onSettings,
  onDelete,
}: BotCardProps) {
  const isConnected = bot.status === "CONNECTED";
  const needsConnect =
    bot.status === "DISCONNECTED" ||
    bot.status === "LOGGED_OUT" ||
    bot.status === "ERROR";
  const canReset = bot.status === "DISCONNECTED" || bot.status === "ERROR";
  const reconnecting = bot.reconnectAttempts > 0 && !isConnected;
  const lastOnline = fmtTime(bot.lastConnectedAt);

  return (
    <div className="card group flex flex-col gap-3 p-5 transition hover:border-line-strong hover:shadow-[0_8px_30px_-12px_rgba(0,0,0,0.6)]">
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

      {/* Info koneksi */}
      <div className="min-h-[1rem] space-y-0.5 text-[11px] leading-tight">
        {reconnecting && (
          <p className="text-warn">
            Menyambung ulang… (percobaan {bot.reconnectAttempts}/5)
          </p>
        )}
        {bot.status === "ERROR" && bot.lastError && (
          <p className="text-danger">{bot.lastError}</p>
        )}
        {!isConnected &&
          !reconnecting &&
          bot.status !== "ERROR" &&
          bot.lastDisconnectReason && (
            <p className="text-faint">{bot.lastDisconnectReason}</p>
          )}
        {lastOnline && (
          <p className="text-faint">
            {isConnected ? "Terhubung sejak" : "Online terakhir"}: {lastOnline}
          </p>
        )}
      </div>

      <div className="space-y-2 border-t border-line pt-4">
        {/* Baris 1: aksi koneksi kontekstual (sesuai status), lebar merata */}
        <div className="flex gap-2">
          {bot.status === "QR" && (
            <button
              onClick={() => onShowQr(bot)}
              className={`${BTN_BASE} flex-1 bg-warn-soft text-warn hover:brightness-125`}
            >
              Lihat QR
            </button>
          )}
          {needsConnect && (
            <button
              onClick={() => onReconnect(bot)}
              disabled={busy}
              className={`${BTN_BASE} flex-1 bg-brand font-semibold text-brand-ink hover:bg-brand-strong`}
            >
              Hubungkan
            </button>
          )}
          {canReset && (
            <button
              onClick={() => onReset(bot)}
              disabled={busy}
              title="Putus session lama & scan QR baru (ganti nomor WhatsApp)"
              className={`${BTN_BASE} flex-1 border border-line text-muted hover:border-line-strong hover:bg-surface-2 hover:text-ink`}
            >
              Ganti akun
            </button>
          )}
          {isConnected && (
            <>
              <button
                onClick={() => onDisconnect(bot)}
                disabled={busy}
                title="Putuskan tanpa logout — session tetap, bisa Hubungkan lagi tanpa QR"
                className={`${BTN_BASE} flex-1 border border-line text-muted hover:border-line-strong hover:bg-surface-2 hover:text-ink`}
              >
                Putuskan
              </button>
              <button
                onClick={() => onLogout(bot)}
                disabled={busy}
                title="Logout dari WhatsApp — hapus session, perlu scan QR ulang"
                className={`${BTN_BASE} flex-1 border border-danger/25 text-danger hover:bg-danger-soft`}
              >
                Logout
              </button>
            </>
          )}
        </div>
        {/* Baris 2: utilitas (kiri) + destruktif (kanan), lebar merata */}
        <div className="flex gap-2">
          <button
            onClick={() => onSettings(bot)}
            className={`${BTN_BASE} flex-1 border border-line text-muted hover:border-line-strong hover:bg-surface-2 hover:text-ink`}
          >
            Pengaturan
          </button>
          <button
            onClick={() => onDelete(bot)}
            disabled={busy}
            className={`${BTN_BASE} flex-1 border border-danger/25 text-danger hover:bg-danger-soft`}
          >
            Hapus
          </button>
        </div>
      </div>
    </div>
  );
}
