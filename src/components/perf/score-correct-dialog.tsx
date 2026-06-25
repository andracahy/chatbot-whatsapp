"use client";

import { useState } from "react";

const FIELDS = [
  { key: "helpfulness", label: "Membantu" },
  { key: "clarity", label: "Kejelasan" },
  { key: "politeness", label: "Kesopanan" },
  { key: "resolution", label: "Tuntas" },
] as const;

type Vals = Record<(typeof FIELDS)[number]["key"], number>;

type Reasons = Record<(typeof FIELDS)[number]["key"], string>;

// Koreksi skor AI (admin) → PATCH /api/scoring/[conversationId].
export default function ScoreCorrectDialog({
  conversationId,
  initial,
  initialReasons,
  initialSummary,
  onClose,
  onSaved,
}: {
  conversationId: string;
  initial: Partial<Vals>;
  initialReasons?: Partial<Reasons>;
  initialSummary?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [vals, setVals] = useState<Vals>({
    helpfulness: initial.helpfulness ?? 0,
    clarity: initial.clarity ?? 0,
    politeness: initial.politeness ?? 0,
    resolution: initial.resolution ?? 0,
  });
  const [reasons, setReasons] = useState<Reasons>({
    helpfulness: initialReasons?.helpfulness ?? "",
    clarity: initialReasons?.clarity ?? "",
    politeness: initialReasons?.politeness ?? "",
    resolution: initialReasons?.resolution ?? "",
  });
  const [summary, setSummary] = useState(initialSummary ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const composite = Math.round(((vals.helpfulness + vals.clarity + vals.politeness + vals.resolution) / 4) * 10) / 10;

  function set(k: keyof Vals, v: number) {
    // Bulatkan ke 1 desimal (hindari 3.7000001 dari step pecahan).
    setVals((p) => ({ ...p, [k]: Math.round(Math.max(0, Math.min(5, v)) * 10) / 10 }));
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/scoring/${conversationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...vals, reasons, summary }),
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
        className="modal-pop flex w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full shrink-0 bg-gradient-to-r from-brand/0 via-brand to-brand/0" />
        <div className="flex shrink-0 items-center gap-2 border-b border-line px-5 py-4">
          <div>
            <h2 className="font-semibold leading-tight text-ink">Koreksi Nilai</h2>
            <p className="text-xs text-muted">Ganti penilaian AI secara manual</p>
          </div>
          <button
            onClick={onClose}
            className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-faint transition hover:bg-surface-2 hover:text-ink"
            aria-label="Tutup"
          >
            ✕
          </button>
        </div>

        <div className="max-h-[70vh] space-y-4 overflow-y-auto px-5 py-5">
          {FIELDS.map((f) => (
            <div key={f.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor={`score-${f.key}`} className="text-sm text-ink">
                  {f.label}
                </label>
                <span className="min-w-[2.75rem] rounded-md bg-surface-2 px-2 py-0.5 text-right text-sm font-semibold tabular-nums text-brand">
                  {vals[f.key].toFixed(1)}
                </span>
              </div>
              <input
                id={`score-${f.key}`}
                type="range"
                min={0}
                max={5}
                step={0.1}
                value={vals[f.key]}
                onChange={(e) => set(f.key, Number(e.target.value))}
                className="w-full cursor-pointer accent-brand"
              />
              <textarea
                value={reasons[f.key]}
                onChange={(e) => setReasons((p) => ({ ...p, [f.key]: e.target.value }))}
                placeholder={`Alasan ${f.label.toLowerCase()} (opsional)`}
                rows={2}
                className="input w-full resize-y text-xs"
              />
            </div>
          ))}
          <div className="flex items-center justify-between border-t border-line pt-3 text-sm">
            <span className="text-muted">Nilai keseluruhan</span>
            <span className="font-semibold tabular-nums text-brand">{composite}/5</span>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="score-summary" className="text-sm text-ink">Ringkasan</label>
            <textarea
              id="score-summary"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Ringkasan penilaian (opsional)"
              rows={3}
              className="input w-full resize-y text-xs"
            />
          </div>
          {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>}
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-line px-5 py-4">
          <button
            onClick={onClose}
            className="rounded-lg border border-line bg-surface px-3.5 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            Batal
          </button>
          <button disabled={saving} onClick={save} className="btn-primary">
            {saving ? "Menyimpan…" : "Simpan"}
          </button>
        </div>
      </div>
    </div>
  );
}
