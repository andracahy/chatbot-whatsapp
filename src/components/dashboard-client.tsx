"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { BotRole, BotStatus } from "@prisma/client";
import { ROLE_LABELS, type BotView } from "@/lib/types";
import { useSocket } from "@/hooks/use-socket";
import { BotCard } from "@/components/bot-card";
import { QrModal } from "@/components/qr-modal";

const ROLES = Object.keys(ROLE_LABELS) as BotRole[];

export default function DashboardClient({
  initialBots,
}: {
  initialBots: BotView[];
}) {
  const router = useRouter();
  const [bots, setBots] = useState<BotView[]>(initialBots);
  const [qrDataUrls, setQrDataUrls] = useState<Record<string, string>>({});
  const [qrBotId, setQrBotId] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());

  // Form buat bot
  const [name, setName] = useState("");
  const [role, setRole] = useState<BotRole>("SALES");
  const [creating, setCreating] = useState(false);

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

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/bots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), role }),
      });
      if (!res.ok) throw new Error("Gagal membuat bot");
      const { bot } = (await res.json()) as { bot: BotView };
      setBots((prev) => [
        { ...bot, createdAt: new Date().toISOString() },
        ...prev,
      ]);
      setName("");
      setQrBotId(bot.id); // buka modal QR realtime
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal membuat bot");
    } finally {
      setCreating(false);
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

  async function onLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const qrBot = useMemo(
    () => bots.find((b) => b.id === qrBotId) ?? null,
    [bots, qrBotId],
  );

  return (
    <div className="min-h-screen bg-zinc-100">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <h1 className="text-lg font-semibold text-zinc-900">WA Bot Manager</h1>
          <div className="flex items-center gap-4">
            <Link
              href="/dashboard/chat"
              className="text-sm font-medium text-emerald-600 hover:text-emerald-700"
            >
              Percakapan
            </Link>
            <button
              onClick={onLogout}
              className="text-sm font-medium text-zinc-500 hover:text-zinc-900"
            >
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8">
        {/* Form buat bot */}
        <form
          onSubmit={onCreate}
          className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 sm:flex-row sm:items-end"
        >
          <div className="flex-1 space-y-1">
            <label className="text-sm font-medium text-zinc-700">
              Nama Bot
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="mis. Sales Bogor 1"
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500"
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium text-zinc-700">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as BotRole)}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500 sm:w-44"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={creating}
            className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {creating ? "Membuat..." : "Buat Bot"}
          </button>
        </form>

        {/* Daftar bot */}
        {bots.length === 0 ? (
          <p className="py-12 text-center text-sm text-zinc-400">
            Belum ada bot. Buat bot pertama di atas.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {bots.map((bot) => (
              <BotCard
                key={bot.id}
                bot={bot}
                busy={busyIds.has(bot.id)}
                onShowQr={(b) => setQrBotId(b.id)}
                onReconnect={onReconnect}
                onDelete={onDelete}
              />
            ))}
          </div>
        )}
      </main>

      {qrBot && (
        <QrModal
          botName={qrBot.name}
          status={qrBot.status}
          qrDataUrl={qrDataUrls[qrBot.id] ?? null}
          onClose={() => setQrBotId(null)}
        />
      )}
    </div>
  );
}
