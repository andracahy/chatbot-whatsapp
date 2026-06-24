"use client";

import { useCallback, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { BotRole, BotStatus } from "@prisma/client";
import { ROLE_LABELS, type BotView } from "@/lib/types";
import { useSocket } from "@/hooks/use-socket";
import { BotCard } from "@/components/bot-card";
import { QrModal } from "@/components/qr-modal";
import { BotSettingsModal } from "@/components/bot-settings-modal";
import { Select } from "@/components/ui/select";

const createBotSchema = z.object({
  name: z.string().min(1, "Nama wajib diisi"),
  role: z.string(),
});
type CreateBotFields = z.infer<typeof createBotSchema>;

const ROLES = Object.keys(ROLE_LABELS) as BotRole[];

export default function DashboardClient({
  initialBots,
}: {
  initialBots: BotView[];
}) {
  const [bots, setBots] = useState<BotView[]>(initialBots);
  const [qrDataUrls, setQrDataUrls] = useState<Record<string, string>>({});
  const [qrBotId, setQrBotId] = useState<string | null>(null);
  const [settingsBotId, setSettingsBotId] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());

  // Form buat bot (dalam modal)
  const [showCreate, setShowCreate] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset: resetBotForm,
    formState: { errors: botErrors, isSubmitting: creating },
  } = useForm<CreateBotFields>({
    resolver: zodResolver(createBotSchema),
    defaultValues: { name: "", role: "SALES" },
  });
  const role = watch("role") as BotRole;

  const updateStatus = useCallback((botId: string, status: BotStatus) => {
    setBots((prev) =>
      prev.map((b) => (b.id === botId ? { ...b, status } : b)),
    );
  }, []);

  useSocket({
    onStatus: updateStatus,
    onQr: (botId, qrDataUrl) =>
      setQrDataUrls((prev) => ({ ...prev, [botId]: qrDataUrl })),
  });

  const setBusy = (id: string, on: boolean) =>
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  async function onCreate(data: CreateBotFields) {
    try {
      const res = await fetch("/api/bots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: data.name.trim(), role: data.role }),
      });
      if (!res.ok) throw new Error("Gagal membuat bot");
      const { bot } = (await res.json()) as { bot: BotView };
      setBots((prev) => [
        { ...bot, createdAt: new Date().toISOString() },
        ...prev,
      ]);
      resetBotForm();
      setShowCreate(false); // tutup modal buat bot
      setQrBotId(bot.id); // buka modal QR realtime
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal membuat bot");
    }
  }

  async function onReconnect(bot: BotView) {
    setBusy(bot.id, true);
    try {
      const res = await fetch(`/api/bots/${bot.id}/reconnect`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Gagal menghubungkan");
      updateStatus(bot.id, "CONNECTING");
      setQrBotId(bot.id);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal menghubungkan");
    } finally {
      setBusy(bot.id, false);
    }
  }

  async function onReset(bot: BotView) {
    if (
      !confirm(
        `Ganti akun WhatsApp untuk "${bot.name}"? Session sekarang diputus & perlu scan QR baru.`,
      )
    )
      return;
    setBusy(bot.id, true);
    try {
      const res = await fetch(`/api/bots/${bot.id}/regenerate-qr`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Gagal mengganti akun");
      updateStatus(bot.id, "CONNECTING");
      setQrBotId(bot.id);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal mengganti akun");
    } finally {
      setBusy(bot.id, false);
    }
  }

  async function onDisconnect(bot: BotView) {
    setBusy(bot.id, true);
    try {
      const res = await fetch(`/api/bots/${bot.id}/disconnect`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Gagal memutuskan koneksi");
      updateStatus(bot.id, "DISCONNECTED");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal memutuskan koneksi");
    } finally {
      setBusy(bot.id, false);
    }
  }

  async function onLogout(bot: BotView) {
    if (
      !confirm(
        `Logout "${bot.name}" dari WhatsApp? Perlu scan QR ulang untuk menghubungkan lagi.`,
      )
    )
      return;
    setBusy(bot.id, true);
    try {
      const res = await fetch(`/api/bots/${bot.id}/logout`, { method: "POST" });
      if (!res.ok) throw new Error("Gagal logout");
      updateStatus(bot.id, "LOGGED_OUT");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal logout");
    } finally {
      setBusy(bot.id, false);
    }
  }

  async function onDelete(bot: BotView) {
    if (!confirm(`Hapus bot "${bot.name}"?`)) return;
    setBusy(bot.id, true);
    try {
      const res = await fetch(`/api/bots/${bot.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Gagal menghapus");
      setBots((prev) => prev.filter((b) => b.id !== bot.id));
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal menghapus");
    } finally {
      setBusy(bot.id, false);
    }
  }

  const qrBot = useMemo(
    () => bots.find((b) => b.id === qrBotId) ?? null,
    [bots, qrBotId],
  );
  const settingsBot = useMemo(
    () => bots.find((b) => b.id === settingsBotId) ?? null,
    [bots, settingsBotId],
  );

  return (
    <>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Bot</h1>
            <p className="mt-1 text-sm text-muted">
              Kelola koneksi WhatsApp & balasan AI tiap bot.
            </p>
          </div>
          <button onClick={() => setShowCreate(true)} className="btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Tambah Bot
          </button>
        </div>

        {/* Daftar bot */}
        {bots.length === 0 ? (
          <div className="card flex flex-col items-center gap-3 px-4 py-16 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="7" width="16" height="12" rx="2.5" />
                <path d="M12 7V4M9 12h.01M15 12h.01M9 16h6" />
              </svg>
            </span>
            <p className="text-sm font-medium text-ink">Belum ada bot</p>
            <p className="text-sm text-muted">
              Mulai dengan menambahkan bot pertama.
            </p>
            <button
              onClick={() => setShowCreate(true)}
              className="btn-primary mt-1"
            >
              Tambah Bot
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {bots.map((bot) => (
              <BotCard
                key={bot.id}
                bot={bot}
                busy={busyIds.has(bot.id)}
                onShowQr={(b) => setQrBotId(b.id)}
                onReconnect={onReconnect}
                onReset={onReset}
                onDisconnect={onDisconnect}
                onLogout={onLogout}
                onSettings={(b) => setSettingsBotId(b.id)}
                onDelete={onDelete}
              />
            ))}
          </div>
        )}
      </div>

      {showCreate && (
        <div
          className="modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => !creating && setShowCreate(false)}
        >
          <form
            onSubmit={handleSubmit(onCreate)}
            onClick={(e) => e.stopPropagation()}
            className="modal-pop card w-full max-w-md overflow-hidden p-0 shadow-2xl"
          >
            {/* Aksen atas */}
            <div className="h-1 w-full bg-gradient-to-r from-brand/0 via-brand to-brand/0" />

            <div className="flex items-center gap-3 px-5 py-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand ring-1 ring-brand-line">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="7" width="16" height="12" rx="2.5" />
                  <path d="M12 7V4M9 12h.01M15 12h.01M9 16h6" />
                </svg>
              </span>
              <div className="min-w-0">
                <h2 className="font-semibold leading-tight text-ink">
                  Tambah Bot Baru
                </h2>
                <p className="text-xs text-muted">
                  Hubungkan nomor WhatsApp baru
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-faint transition hover:bg-surface-2 hover:text-ink"
                aria-label="Tutup"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 border-t border-line px-5 py-5">
              <div className="space-y-1.5">
                <label className="label">Nama Bot</label>
                <input
                  autoFocus
                  {...register("name")}
                  placeholder="mis. Sales Bogor 1"
                  className="input"
                />
                {botErrors.name && (
                  <p className="text-xs text-danger">{botErrors.name.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <label className="label">Role</label>
                <Select
                  value={role}
                  onChange={(v) => setValue("role", v)}
                  options={ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-line bg-bg-soft/50 px-5 py-4">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="btn-ghost"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={creating}
                className="btn-primary"
              >
                {creating ? "Membuat..." : "Buat Bot"}
              </button>
            </div>
          </form>
        </div>
      )}

      {qrBot && (
        <QrModal
          botName={qrBot.name}
          status={qrBot.status}
          qrDataUrl={qrDataUrls[qrBot.id] ?? null}
          onClose={() => setQrBotId(null)}
        />
      )}

      {settingsBot && (
        <BotSettingsModal
          bot={settingsBot}
          onClose={() => setSettingsBotId(null)}
          onSaved={(updated) =>
            setBots((prev) =>
              prev.map((b) => (b.id === updated.id ? updated : b)),
            )
          }
        />
      )}
    </>
  );
}
