"use client";

import { useEffect, useState } from "react";
import { Select } from "@/components/ui/select";

const PROMPT_ROLES = [
  { value: "SALES", label: "Sales" },
  { value: "SUPPORT", label: "Support" },
  { value: "ADMIN", label: "Admin" },
  { value: "SALES_INTERNAL", label: "Sales Internal" },
];

interface EvalData {
  sampleSize: number;
  compositeMae: number;
  outcomeAgreement: number | null;
  perDim: Record<string, { mae: number; bias: number }>;
}

// Panel akurasi AI: bandingkan skor AI vs koreksi manusia (ground truth). Membuat
// kalibrasi rutin terlihat, bukan endpoint tersembunyi.
function EvalPanel() {
  const [data, setData] = useState<EvalData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/scoring/eval")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-[11px] text-faint">Memuat akurasi…</p>;
  if (!data || data.sampleSize === 0)
    return (
      <p className="text-[11px] text-faint">
        Belum ada data akurasi. Koreksi beberapa skor dulu untuk membandingkan AI vs manusia.
      </p>
    );

  const maeTone = (m: number) => (m <= 0.5 ? "text-brand" : m <= 1 ? "text-warn" : "text-danger");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
        <span className="text-muted">
          Composite MAE <b className={maeTone(data.compositeMae)}>{data.compositeMae}</b>
        </span>
        {data.outcomeAgreement != null && (
          <span className="text-muted">
            Kecocokan hasil <b className="text-ink">{data.outcomeAgreement}%</b>
          </span>
        )}
        <span className="text-faint">n={data.sampleSize} koreksi</span>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {(["helpfulness", "clarity", "politeness", "resolution"] as const).map((d) => {
          const mae = data.perDim[d]?.mae ?? 0;
          const bias = data.perDim[d]?.bias ?? 0;
          return (
            <div key={d} className="rounded-md bg-surface-2 px-2 py-1.5 text-center">
              <p className="text-[9px] uppercase tracking-wide text-faint">{d.slice(0, 4)}</p>
              <p className={`text-xs font-semibold tabular-nums ${maeTone(mae)}`}>{mae}</p>
              <p className="text-[9px] text-faint">bias {bias > 0 ? `+${bias}` : bias}</p>
            </div>
          );
        })}
      </div>
      <p className="text-[10px] text-faint">MAE = rata-rata |AI − manusia| (kecil = akurat). Bias + = AI cenderung tinggi.</p>
    </div>
  );
}

// Editor prompt penilaian AI per-role (admin) → GET/PUT /api/scoring/prompt.
// Dipindah dari halaman Pengaturan ke halaman Transkrip (konteks penilaian).
export default function ScoringPromptDialog({ onClose }: { onClose: () => void }) {
  const [role, setRole] = useState("SALES");
  const [prompt, setPrompt] = useState("");
  const [version, setVersion] = useState(0);
  const [isDefault, setIsDefault] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setLoading(true);
    setSaved(false);
    fetch(`/api/scoring/prompt?role=${role}`)
      .then((r) => r.json())
      .then((d) => {
        setPrompt(d.systemPrompt ?? "");
        setVersion(d.version ?? 0);
        setIsDefault(Boolean(d.isDefault));
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [role]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/scoring/prompt", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, systemPrompt: prompt }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error ?? "Gagal");
      setVersion(d.version ?? version + 1);
      setIsDefault(false);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal");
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
        className="modal-pop flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full shrink-0 bg-gradient-to-r from-brand/0 via-brand to-brand/0" />
        <div className="flex shrink-0 items-center gap-2 border-b border-line px-5 py-4">
          <div>
            <h2 className="font-semibold leading-tight text-ink">Prompt Penilaian AI</h2>
            <p className="text-xs text-muted">
              Fokus penilaian per-role · {isDefault ? "default" : `v${version}`}
            </p>
          </div>
          <button
            onClick={onClose}
            className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-faint transition hover:bg-surface-2 hover:text-ink"
            aria-label="Tutup"
          >
            ✕
          </button>
        </div>

        <div className="space-y-3 px-5 py-5">
          <Select value={role} onChange={setRole} options={PROMPT_ROLES} />
          <textarea
            value={prompt}
            onChange={(e) => {
              setPrompt(e.target.value);
              setSaved(false);
            }}
            rows={8}
            disabled={loading}
            className="input resize-none"
            placeholder={loading ? "Memuat…" : "Persona & fokus penilaian untuk role ini…"}
          />
          <p className="text-[11px] text-faint">
            Format output JSON dikunci sistem; ini hanya mengatur fokus penilaian.
          </p>

          <div className="space-y-2 rounded-xl border border-line bg-surface-2/40 px-3 py-3">
            <p className="text-xs font-semibold text-ink">Akurasi AI (vs koreksi manusia)</p>
            <EvalPanel />
          </div>

          {error && (
            <p className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
          )}
          {saved && (
            <p className="rounded-lg bg-brand-soft px-3 py-2 text-xs text-brand">Prompt tersimpan.</p>
          )}
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-line px-5 py-4">
          <button
            onClick={onClose}
            className="rounded-lg border border-line bg-surface px-3.5 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            Tutup
          </button>
          <button
            disabled={saving || loading || prompt.trim().length < 10}
            onClick={save}
            className="btn-primary"
          >
            {saving ? "Menyimpan…" : "Simpan"}
          </button>
        </div>
      </div>
    </div>
  );
}
