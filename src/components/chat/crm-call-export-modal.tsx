"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Select } from "@/components/ui/select";

// Daftar dipakai client — JANGAN import dari lib/crm/config (menarik prisma ke client).
const PURPOSES = [
  "Service",
  "Jalin Hubungan",
  "Spec",
  "Serie",
  "Tagihan",
  "Konfirmasi Pembayaran",
  "Promo",
  "Undangan",
  "Quotation",
];
type CallType = "Inbound" | "Outbound";

interface Account {
  id: number;
  text: string;
}

export default function CrmCallExportModal({
  conversationId,
  customerName,
  messageIds,
  imageCount,
  onClose,
  onSuccess,
}: {
  conversationId: string;
  customerName: string;
  messageIds: string[];
  imageCount: number;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [subject, setSubject] = useState(`Chat Export: ${customerName}`);
  const [purpose, setPurpose] = useState("Service");
  const [callType, setCallType] = useState<CallType>("Inbound");

  const [search, setSearch] = useState("");
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [account, setAccount] = useState<Account | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [loadingAcc, setLoadingAcc] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needKey, setNeedKey] = useState(false);

  // Debounce pencarian account.
  useEffect(() => {
    if (!accountOpen) return;
    setLoadingAcc(true);
    const t = setTimeout(() => {
      fetch(`/api/crm/accounts?search=${encodeURIComponent(search.trim())}`)
        .then((r) => r.json())
        .then((d) => setAccounts(d.accounts ?? []))
        .catch(() => setAccounts([]))
        .finally(() => setLoadingAcc(false));
    }, 300);
    return () => clearTimeout(t);
  }, [search, accountOpen]);

  async function submit() {
    if (!subject.trim()) return setError("Subject wajib diisi");
    setBusy(true);
    setError(null);
    setNeedKey(false);
    try {
      const res = await fetch(
        `/api/conversations/${conversationId}/export-crm-call`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messageIds,
            callType,
            subject: subject.trim(),
            callPurpose: purpose,
            idRelated: account?.id ?? null,
          }),
        },
      );
      const d = await res.json().catch(() => null);
      if (!res.ok || !d?.success) {
        if (d?.errorCode === "MISSING_CRM_KEY") setNeedKey(true);
        throw new Error(d?.error ?? "Gagal export");
      }
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal export");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={() => !busy && onClose()}
    >
      <div
        className="modal-pop card flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden p-0 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full shrink-0 bg-gradient-to-r from-brand/0 via-brand to-brand/0" />
        <div className="flex shrink-0 items-center gap-3 px-5 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand ring-1 ring-brand-line">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 3h6v6M20 3l-8 8" />
              <path d="M20 15.5v3a2 2 0 0 1-2.2 2 18 18 0 0 1-7.8-2.8 17.5 17.5 0 0 1-5.4-5.4A18 18 0 0 1 1.8 2.5 2 2 0 0 1 3.8 3h2.7a2 2 0 0 1 2 1.7c.1.9.3 1.7.6 2.5a2 2 0 0 1-.5 2L7.3 12a14 14 0 0 0 4.7 4.7l.8-1.3a2 2 0 0 1 2-.5c.8.3 1.6.5 2.5.6a2 2 0 0 1 1.7 2Z" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 className="font-semibold leading-tight text-ink">Export to Call</h2>
            <p className="text-xs text-muted">
              {customerName} · {messageIds.length} pesan
              {imageCount > 0 && ` · ${imageCount} foto`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-faint transition hover:bg-surface-2 hover:text-ink"
            aria-label="Tutup"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto border-t border-line px-5 py-5">
          {/* Account tujuan */}
          <div className="space-y-1.5">
            <label className="label">Account Tujuan (opsional)</label>
            {account ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-brand-line bg-brand-soft px-3 py-2 text-sm text-brand">
                <span className="truncate">{account.text}</span>
                <button
                  type="button"
                  onClick={() => setAccount(null)}
                  className="shrink-0 text-xs hover:underline"
                >
                  Ganti
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onFocus={() => setAccountOpen(true)}
                  placeholder="Cari nama account CRM…"
                  className="input"
                />
                {accountOpen && (
                  <div className="max-h-40 overflow-y-auto rounded-xl border border-line bg-surface-2">
                    {loadingAcc ? (
                      <p className="px-3 py-2 text-xs text-faint">Memuat…</p>
                    ) : accounts.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-faint">Tidak ada hasil.</p>
                    ) : (
                      accounts.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => {
                            setAccount(a);
                            setAccountOpen(false);
                          }}
                          className="block w-full truncate px-3 py-2 text-left text-sm text-muted transition hover:bg-surface-3 hover:text-ink"
                        >
                          {a.text}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="label">Subject</label>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={200}
              className="input"
            />
          </div>

          <div className="space-y-1.5">
            <label className="label">Tujuan Panggilan</label>
            <Select
              value={purpose}
              onChange={setPurpose}
              options={PURPOSES.map((p) => ({ value: p, label: p }))}
            />
          </div>

          <div className="space-y-1.5">
            <label className="label">Tipe Call</label>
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

          {error && (
            <div className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
              {error}
              {needKey && (
                <>
                  {" "}
                  <Link href="/dashboard/profile" className="underline">
                    Atur API key CRM
                  </Link>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-line bg-bg-soft/50 px-5 py-4">
          <button type="button" onClick={onClose} className="btn-ghost">
            Batal
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy || !subject.trim()}
            className="btn-primary"
          >
            {busy ? "Mengekspor…" : "Export"}
          </button>
        </div>
      </div>
    </div>
  );
}
