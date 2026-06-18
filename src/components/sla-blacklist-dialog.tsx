"use client";

import { useEffect, useState } from "react";

interface Exclusion {
  id: string;
  identifier: string;
  scope: "GLOBAL" | "PER_BOT";
  botId: string | null;
  label: string | null;
}

// Kelola blacklist SLA: nomor yang di-blacklist tak muncul di "Belum Dibalas" &
// "Sedang Chat" untuk SEMUA bot (scope selalu GLOBAL). GET/POST/DELETE
// /api/sla/exclusions (admin).
export default function SlaBlacklistDialog({
  onClose,
  onChanged,
}: {
  onClose: () => void;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<Exclusion[]>([]);
  const [identifier, setIdentifier] = useState("");
  const [busy, setBusy] = useState(false);

  function load() {
    fetch("/api/sla/exclusions")
      .then((r) => r.json())
      .then((d) => setItems(d.exclusions ?? []))
      .catch(() => undefined);
  }

  useEffect(() => {
    load();
  }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!identifier.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/sla/exclusions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: identifier.trim(), scope: "GLOBAL" }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error ?? "Gagal");
      setIdentifier("");
      load();
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    await fetch(`/api/sla/exclusions/${id}`, { method: "DELETE" }).catch(() => undefined);
    setItems((prev) => prev.filter((x) => x.id !== id));
    onChanged();
  }

  return (
    <div
      className="modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="modal-pop flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full shrink-0 bg-gradient-to-r from-brand/0 via-brand to-brand/0" />

        {/* Header */}
        <div className="flex shrink-0 items-center gap-3 border-b border-line px-5 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted ring-1 ring-line">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 className="font-semibold leading-tight text-ink">Blacklist SLA</h2>
            <p className="text-xs text-muted">Sembunyikan dari Belum Dibalas &amp; Sedang Chat</p>
          </div>
          <button
            onClick={onClose}
            className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-faint transition hover:bg-surface-2 hover:text-ink"
            aria-label="Tutup"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {/* Tambah */}
          <form onSubmit={add} className="space-y-2">
            <div className="flex gap-2">
              <input
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Nomor WhatsApp (mis. 628123456789)"
                className="input flex-1"
              />
              <button disabled={busy || !identifier.trim()} className="btn-primary shrink-0">
                {busy ? "…" : "Tambah"}
              </button>
            </div>
            <p className="text-xs text-faint">
              Berlaku untuk semua bot. Nomor tetap bisa membalas — hanya tak dihitung SLA.
            </p>
          </form>

          {/* Daftar */}
          <div className="space-y-2">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Diabaikan {items.length > 0 && `(${items.length})`}
            </p>
            {items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line py-8 text-center text-sm text-faint">
                Belum ada nomor yang diabaikan.
              </div>
            ) : (
              <div className="space-y-1.5">
                {items.map((e) => (
                  <div
                    key={e.id}
                    className="group flex items-center gap-3 rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface text-faint ring-1 ring-line">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" />
                      </svg>
                    </span>
                    <div className="min-w-0 flex-1">
                      {e.label && (
                        <p className="truncate text-sm font-medium text-ink">{e.label}</p>
                      )}
                      <p className="truncate font-mono text-xs text-muted">{e.identifier}</p>
                    </div>
                    {e.scope === "PER_BOT" && (
                      <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[10px] text-faint ring-1 ring-line">
                        bot tertentu
                      </span>
                    )}
                    <button
                      onClick={() => remove(e.id)}
                      className="shrink-0 rounded-lg px-2 py-1 text-xs text-muted transition hover:bg-danger-soft hover:text-danger"
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
