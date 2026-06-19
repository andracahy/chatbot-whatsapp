"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Select } from "@/components/ui/select";

interface BotOpt {
  id: string;
  name: string;
}
interface SessionItem {
  conversationId: string;
  name: string | null;
  phone: string;
  messageCount: number;
  lastMessageAt: string | null;
}
type CallType = "Inbound" | "Outbound";

function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function ExportCallClient() {
  const [bots, setBots] = useState<BotOpt[]>([]);
  const [botId, setBotId] = useState("");
  const [date, setDate] = useState(todayLocal());
  const [callType, setCallType] = useState<CallType>("Inbound");

  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [exporting, setExporting] = useState(false);
  const [result, setResult] = useState<
    | { type: "ok"; total: number; succeeded: number; failed: number }
    | { type: "err"; msg: string; needKey?: boolean }
    | null
  >(null);

  useEffect(() => {
    fetch("/api/bots")
      .then((r) => r.json())
      .then((d) => {
        const list = (d.bots ?? []) as BotOpt[];
        setBots(list);
        if (list[0]) setBotId(list[0].id);
      })
      .catch(() => undefined);
  }, []);

  const loadSessions = useCallback(() => {
    if (!botId || !date) return;
    setLoading(true);
    setSelected(new Set());
    setResult(null);
    fetch(`/api/crm/active-sessions?botId=${botId}&date=${date}`)
      .then((r) => r.json())
      .then((d) => setSessions(d.sessions ?? []))
      .finally(() => setLoading(false));
  }, [botId, date]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleAll() {
    setSelected((prev) =>
      prev.size === sessions.length
        ? new Set()
        : new Set(sessions.map((s) => s.conversationId)),
    );
  }

  async function exportSelected() {
    if (selected.size === 0) return;
    setExporting(true);
    setResult(null);
    try {
      const res = await fetch("/api/crm/export-call/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          callType,
          conversationIds: Array.from(selected),
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        setResult({
          type: "err",
          msg: d?.error ?? "Gagal export",
          needKey: d?.errorCode === "MISSING_CRM_KEY",
        });
        return;
      }
      setResult({ type: "ok", total: d.total, succeeded: d.succeeded, failed: d.failed });
      setSelected(new Set());
      loadSessions();
    } catch {
      setResult({ type: "err", msg: "Gagal terhubung ke server" });
    } finally {
      setExporting(false);
    }
  }

  const allSelected = sessions.length > 0 && selected.size === sessions.length;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 4h6v6M20 4l-7 7" />
            <path d="M21 15.5v3a2 2 0 0 1-2.2 2 19 19 0 0 1-8.3-3 18.5 18.5 0 0 1-5.7-5.7 19 19 0 0 1-3-8.4A2 2 0 0 1 3.8 3h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.5 2.1L8 10.4a15 15 0 0 0 5.6 5.6l1-1a2 2 0 0 1 2.1-.4c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2Z" />
          </svg>
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Export Call</h1>
          <p className="text-sm text-muted">
            Pilih banyak session sekaligus → record CRM Call di SmartJMP.
          </p>
        </div>
      </div>

      {/* Filter */}
      <div className="card grid gap-4 p-5 sm:grid-cols-3">
        <div className="space-y-1.5">
          <label className="label">Bot</label>
          <Select
            value={botId}
            onChange={setBotId}
            options={bots.map((b) => ({ value: b.id, label: b.name }))}
            placeholder="Pilih bot"
          />
        </div>
        <div className="space-y-1.5">
          <label className="label">Tanggal</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="input"
          />
        </div>
        <div className="space-y-1.5">
          <label className="label">Jenis Panggilan</label>
          <div className="flex gap-2">
            {(["Inbound", "Outbound"] as CallType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setCallType(t)}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition ${
                  callType === t
                    ? "border-brand-line bg-brand-soft text-brand"
                    : "border-line bg-surface-2 text-muted hover:text-ink"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Session list */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <p className="text-sm font-medium text-ink">
            Session Aktif{" "}
            <span className="text-xs text-faint">({sessions.length})</span>
          </p>
          {sessions.length > 0 && (
            <button onClick={toggleAll} className="text-xs text-brand hover:underline">
              {allSelected ? "Batal pilih" : "Pilih semua"}
            </button>
          )}
        </div>

        {loading ? (
          <p className="p-4 text-sm text-faint">Memuat session…</p>
        ) : sessions.length === 0 ? (
          <p className="p-4 text-sm text-faint">Tidak ada session di tanggal ini.</p>
        ) : (
          sessions.map((s) => {
            const on = selected.has(s.conversationId);
            return (
              <button
                key={s.conversationId}
                onClick={() => toggle(s.conversationId)}
                className="flex w-full items-center gap-3 border-b border-line px-4 py-2.5 text-left transition last:border-0 hover:bg-surface-2/50"
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                    on ? "border-brand bg-brand text-brand-ink" : "border-line-strong"
                  }`}
                >
                  {on && (
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">
                    {s.name ?? `+${s.phone}`}
                  </span>
                  <span className="block truncate text-xs text-faint">
                    {s.phone} · {s.messageCount} pesan
                  </span>
                </span>
                {s.lastMessageAt && (
                  <span className="shrink-0 text-xs text-faint">
                    {new Date(s.lastMessageAt).toLocaleTimeString("id-ID", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Result banner */}
      {result?.type === "ok" && (
        <div className="rounded-xl border border-brand-line bg-brand-soft px-4 py-3 text-sm text-brand">
          Selesai: {result.succeeded} berhasil
          {result.failed > 0 && (
            <span className="text-warn"> · {result.failed} gagal</span>
          )}{" "}
          dari {result.total} session.
        </div>
      )}
      {result?.type === "err" && (
        <div className="rounded-xl border border-danger-soft bg-danger-soft px-4 py-3 text-sm text-danger">
          {result.msg}
          {result.needKey && (
            <>
              {" "}
              <Link href="/dashboard/profile" className="underline">
                Atur API key CRM
              </Link>
            </>
          )}
        </div>
      )}

      {/* Action */}
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs text-faint">
          {selected.size} terpilih · Subject auto, Call Purpose default <em>Spec</em>.
        </p>
        <button
          onClick={exportSelected}
          disabled={selected.size === 0 || exporting}
          className="btn-primary"
        >
          {exporting ? "Mengekspor…" : "Export ke CRM Call"}
        </button>
      </div>
    </div>
  );
}
