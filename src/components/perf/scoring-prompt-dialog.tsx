"use client";

import { useEffect, useState } from "react";
import { Select } from "@/components/ui/select";

const PROMPT_ROLES = [
  { value: "SALES", label: "Sales" },
  { value: "SUPPORT", label: "Support" },
  { value: "ADMIN", label: "Admin" },
  { value: "SALES_INTERNAL", label: "Sales Internal" },
];

interface PromptVersion {
  version: number;
  systemPrompt: string;
  updatedBy: string | null;
  createdAt: string;
}

// Editor prompt penilaian AI per-role (admin) → GET/PUT /api/scoring/prompt.
// Dipindah dari halaman Pengaturan ke halaman Transkrip (konteks penilaian).
export default function ScoringPromptDialog({ onClose }: { onClose: () => void }) {
  const [role, setRole] = useState("SALES");
  const [prompt, setPrompt] = useState("");
  const [loadedPrompt, setLoadedPrompt] = useState(""); // teks versi aktif (baseline dirty-check)
  const [version, setVersion] = useState(0);
  const [isDefault, setIsDefault] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [versions, setVersions] = useState<PromptVersion[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  function refreshVersions(r: string) {
    fetch(`/api/scoring/prompt/versions?role=${r}`)
      .then((res) => res.json())
      .then((d) => setVersions(d.versions ?? []))
      .catch(() => setVersions([]));
  }

  useEffect(() => {
    setLoading(true);
    setSaved(false);
    fetch(`/api/scoring/prompt?role=${role}`)
      .then((r) => r.json())
      .then((d) => {
        setPrompt(d.systemPrompt ?? "");
        setLoadedPrompt(d.systemPrompt ?? "");
        setVersion(d.version ?? 0);
        setIsDefault(Boolean(d.isDefault));
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
    refreshVersions(role);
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
      // Sukses → tutup modal (UX: jangan menggantung). Perubahan hanya pengaruhi
      // penilaian berikutnya, tak perlu konfirmasi di tempat.
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal");
      setSaving(false);
    }
  }

  // Rollback: aktifkan versi lama langsung (pointer ke versi itu, tanpa versi baru).
  async function activate(v: PromptVersion) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/scoring/prompt/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, version: v.version }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error ?? "Gagal");
      const text = d.systemPrompt ?? v.systemPrompt;
      setPrompt(text);
      setLoadedPrompt(text);
      setVersion(d.version ?? v.version);
      setIsDefault(false);
      setSaved(true);
      refreshVersions(role);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal");
    } finally {
      setSaving(false);
    }
  }

  // Hapus satu versi dari riwayat (tak bisa versi aktif).
  async function del(v: PromptVersion) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/scoring/prompt/versions?role=${role}&version=${v.version}`, {
        method: "DELETE",
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error ?? "Gagal");
      refreshVersions(role);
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

          {/* Riwayat versi + rollback (Pakai = langsung aktifkan versi itu). */}
          <div className="rounded-xl border border-line bg-surface-2/40">
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold text-ink"
            >
              <span>Riwayat versi{versions.length > 0 ? ` (${versions.length})` : ""}</span>
              <span className="text-faint">{showHistory ? "▲" : "▼"}</span>
            </button>
            {showHistory && (
              <div className="max-h-44 space-y-1 overflow-y-auto border-t border-line px-2 py-2">
                {versions.length === 0 ? (
                  <p className="px-1 py-2 text-[11px] text-faint">Belum ada riwayat.</p>
                ) : (
                  versions.map((v) => (
                    <div key={v.version} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-medium text-ink">
                          v{v.version}
                          {v.version === version ? <span className="text-brand"> · aktif</span> : ""}
                        </p>
                        <p className="truncate text-[10px] text-faint">
                          {v.updatedBy ?? "—"} ·{" "}
                          {new Date(v.createdAt).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => activate(v)}
                        disabled={saving || v.version === version}
                        title="Aktifkan versi ini (rollback)"
                        className="shrink-0 rounded-md border border-line px-2 py-1 text-[10px] text-muted transition hover:bg-surface-3 hover:text-ink disabled:opacity-40"
                      >
                        {v.version === version ? "Aktif" : "Pakai"}
                      </button>
                      <button
                        type="button"
                        onClick={() => del(v)}
                        disabled={saving || v.version === version}
                        title={v.version === version ? "Tak bisa hapus versi aktif" : "Hapus versi ini"}
                        className="shrink-0 rounded-md border border-line px-1.5 py-1 text-[10px] text-faint transition hover:bg-danger-soft hover:text-danger disabled:opacity-30"
                      >
                        ✕
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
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
            disabled={saving || loading || prompt.trim().length < 10 || prompt === loadedPrompt}
            onClick={save}
            className="btn-primary"
            title={prompt === loadedPrompt ? "Tak ada perubahan" : undefined}
          >
            {saving ? "Menyimpan…" : "Simpan"}
          </button>
        </div>
      </div>
    </div>
  );
}
