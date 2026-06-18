"use client";

import { useState } from "react";

const MIN = 1;
const MAX = 60;

// Dialog ambang SLA. Hero = pita zona (Cepat/Mulai lambat/Terlambat) proporsional
// dengan penanda menit, biar batas waktu langsung kebayang. Stepper menit terpusat
// per-zona. Simpan → PATCH /api/sla/config (admin). warning < breach wajib.
export default function SlaThresholdDialog({
  current,
  onClose,
  onSaved,
}: {
  current: { warningMs: number; breachMs: number };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [warning, setWarning] = useState(Math.round(current.warningMs / 60000) || 3);
  const [breach, setBreach] = useState(Math.round(current.breachMs / 60000) || 5);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = warning >= MIN && breach <= MAX && warning < breach;

  // Proporsi pita: ujung kanan = breach + buffer agar zona merah selalu terlihat.
  const end = breach + Math.max(2, Math.round(breach * 0.5));
  const pct = (m: number) => `${(m / end) * 100}%`;

  async function save() {
    if (!valid) {
      setError("Ambang “Mulai lambat” harus lebih kecil dari “Terlambat”.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/sla/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ warningMs: warning * 60000, breachMs: breach * 60000 }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error ?? "Gagal menyimpan");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="modal-pop flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full shrink-0 bg-gradient-to-r from-brand/0 via-brand to-brand/0" />

        {/* Header */}
        <div className="flex shrink-0 items-center gap-3 border-b border-line px-5 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand ring-1 ring-brand-line">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 className="font-semibold leading-tight text-ink">Setting SLA</h2>
            <p className="text-xs text-muted">Seberapa cepat balasan dianggap tepat waktu</p>
          </div>
          <button
            onClick={onClose}
            className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-faint transition hover:bg-surface-2 hover:text-ink"
            aria-label="Tutup"
          >
            ✕
          </button>
        </div>

        <div className="space-y-5 px-5 py-5">
          {/* Pita zona — pratinjau visual */}
          <div>
            <div className="flex h-3 w-full overflow-hidden rounded-full ring-1 ring-line">
              <div className="h-full bg-brand/70" style={{ width: pct(warning) }} />
              <div className="h-full bg-warn/70" style={{ width: pct(breach - warning) }} />
              <div className="h-full flex-1 bg-danger/70" />
            </div>
            {/* Penanda menit di batas zona */}
            <div className="relative mt-1 h-4 text-[10px] tabular-nums text-faint">
              <span className="absolute left-0">0</span>
              <span className="absolute -translate-x-1/2" style={{ left: pct(warning) }}>
                {warning}m
              </span>
              <span className="absolute -translate-x-1/2" style={{ left: pct(breach) }}>
                {breach}m
              </span>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-medium">
              <Legend dot="bg-brand" text="text-brand" label="Cepat" />
              <Legend dot="bg-warn" text="text-warn" label="Mulai lambat" />
              <Legend dot="bg-danger" text="text-danger" label="Terlambat" />
            </div>
          </div>

          {/* Stepper per zona */}
          <div className="grid grid-cols-2 gap-3">
            <Stepper
              label="Mulai lambat"
              hint="ambang kuning"
              value={warning}
              onChange={(v) => setWarning(Math.min(MAX, Math.max(MIN, v)))}
              tone="text-warn"
              accent="bg-warn"
            />
            <Stepper
              label="Terlambat"
              hint="ambang merah"
              value={breach}
              onChange={(v) => setBreach(Math.min(MAX, Math.max(MIN, v)))}
              tone="text-danger"
              accent="bg-danger"
            />
          </div>

          {error && (
            <p className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-5 py-4">
          <button
            onClick={onClose}
            className="rounded-lg border border-line bg-surface px-3.5 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            Batal
          </button>
          <button disabled={saving || !valid} onClick={save} className="btn-primary">
            {saving ? "Menyimpan…" : "Simpan"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Legend({ dot, text, label }: { dot: string; text: string; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${text}`}>
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

function Stepper({
  label,
  hint,
  value,
  onChange,
  tone,
  accent,
}: {
  label: string;
  hint: string;
  value: number;
  onChange: (v: number) => void;
  tone: string;
  accent: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-surface-2 p-3">
      <span className={`absolute inset-y-0 left-0 w-1 ${accent}`} />
      <div className="pl-1">
        <p className="text-xs font-semibold text-ink">{label}</p>
        <p className="text-[10px] text-faint">{hint}</p>
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onChange(value - 1)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-lg text-muted transition hover:border-brand-line hover:bg-surface-3 hover:text-ink"
            aria-label="Kurangi"
          >
            −
          </button>
          <div className="flex items-baseline gap-1">
            <span className={`text-3xl font-bold tabular-nums ${tone}`}>{value}</span>
            <span className="text-[10px] text-faint">mnt</span>
          </div>
          <button
            type="button"
            onClick={() => onChange(value + 1)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-lg text-muted transition hover:border-brand-line hover:bg-surface-3 hover:text-ink"
            aria-label="Tambah"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}
