"use client";

import { useEffect, useState } from "react";

type Status = { type: "success" | "error"; msg: string } | null;

// ── Ikon kecil (sejalur dengan gaya stroke di sidebar) ─────────────────────
function Icon({ name, className }: { name: string; className?: string }) {
  const c = {
    width: 16,
    height: 16,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
  };
  switch (name) {
    case "id":
      return (
        <svg {...c}>
          <rect x="3" y="5" width="18" height="14" rx="2.5" />
          <circle cx="9" cy="11" r="2" />
          <path d="M5.5 16a3.5 3.5 0 0 1 7 0M15 9h3M15 13h3" />
        </svg>
      );
    case "shield":
      return (
        <svg {...c}>
          <path d="M12 3 5 6v5c0 4.2 2.9 7.4 7 8.7 4.1-1.3 7-4.5 7-8.7V6l-7-3Z" />
          <path d="m9.2 12 1.9 1.9L15 10" />
        </svg>
      );
    case "lock":
      return (
        <svg {...c}>
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
      );
    case "check":
      return (
        <svg {...c}>
          <path d="M20 6 9 17l-5-5" />
        </svg>
      );
    case "alert":
      return (
        <svg {...c}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v4M12 16h.01" />
        </svg>
      );
    case "eye":
      return (
        <svg {...c}>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "eye-off":
      return (
        <svg {...c}>
          <path d="M10.7 6.2A9.7 9.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3 3.7M6.6 6.6A16 16 0 0 0 2 12s3.5 7 10 7a9.6 9.6 0 0 0 4.5-1.1M3 3l18 18" />
          <path d="M9.5 9.6a3 3 0 0 0 4.2 4.2" />
        </svg>
      );
    case "key":
      return (
        <svg {...c}>
          <circle cx="7.5" cy="15.5" r="4.5" />
          <path d="m10.7 12.3 9.3-9.3M16 6l3 3M19 3l2 2" />
        </svg>
      );
    default:
      return null;
  }
}

// ── Banner status inline (pengganti alert()) ───────────────────────────────
function StatusBanner({ status }: { status: Status }) {
  if (!status) return null;
  const ok = status.type === "success";
  return (
    <div
      role="status"
      className={`fade-up flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium ${
        ok
          ? "border-brand-line bg-brand-soft text-brand"
          : "border-danger-soft bg-danger-soft text-danger"
      }`}
    >
      <Icon name={ok ? "check" : "alert"} />
      <span>{status.msg}</span>
    </div>
  );
}

// ── Kekuatan password ──────────────────────────────────────────────────────
function pwScore(pw: string): number {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 6) s++;
  if (pw.length >= 10) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(s, 4);
}

const PW_META = [
  { label: "—", color: "var(--color-faint)" },
  { label: "Lemah", color: "var(--color-danger)" },
  { label: "Sedang", color: "var(--color-warn)" },
  { label: "Kuat", color: "var(--color-info)" },
  { label: "Sangat kuat", color: "var(--color-brand)" },
] as const;

function PasswordMeter({ value }: { value: string }) {
  const score = pwScore(value);
  const meta = PW_META[score];
  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className="h-1 flex-1 rounded-full transition-colors duration-300"
            style={{
              background:
                i < score ? meta.color : "var(--color-surface-3)",
            }}
          />
        ))}
      </div>
      <p className="text-[11px] text-faint">
        Kekuatan:{" "}
        <span style={{ color: meta.color }} className="font-medium">
          {meta.label}
        </span>
      </p>
    </div>
  );
}

export default function ProfileClient({
  user,
}: {
  user: { username: string; displayName: string | null; role: string };
}) {
  const [displayName, setDisplayName] = useState(user.displayName ?? "");
  const [savingName, setSavingName] = useState(false);
  const [nameStatus, setNameStatus] = useState<Status>(null);

  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwStatus, setPwStatus] = useState<Status>(null);

  const initial = (user.displayName ?? user.username).charAt(0).toUpperCase();
  const mismatch = !!newPw && !!confirmPw && newPw !== confirmPw;

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setSavingName(true);
    setNameStatus(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: displayName.trim() || null }),
      });
      if (!res.ok) throw new Error("Gagal menyimpan nama tampilan");
      setNameStatus({ type: "success", msg: "Nama tampilan tersimpan." });
    } catch (err) {
      setNameStatus({
        type: "error",
        msg: err instanceof Error ? err.message : "Gagal menyimpan",
      });
    } finally {
      setSavingName(false);
    }
  }

  async function savePw(e: React.FormEvent) {
    e.preventDefault();
    setPwStatus(null);
    if (newPw.length < 6)
      return setPwStatus({ type: "error", msg: "Password baru minimal 6 karakter." });
    if (newPw !== confirmPw)
      return setPwStatus({ type: "error", msg: "Konfirmasi password tidak cocok." });
    setSavingPw(true);
    try {
      const res = await fetch("/api/profile/password", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Gagal mengubah password");
      setCurrentPw("");
      setNewPw("");
      setConfirmPw("");
      setPwStatus({ type: "success", msg: "Password berhasil diperbarui." });
    } catch (err) {
      setPwStatus({
        type: "error",
        msg: err instanceof Error ? err.message : "Gagal",
      });
    } finally {
      setSavingPw(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      {/* ── Hero identitas ─────────────────────────────────────────── */}
      <header className="fade-up relative overflow-hidden rounded-2xl border border-line bg-surface p-6 sm:p-7">
        {/* Glow brand di sudut kanan-atas */}
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full"
          style={{
            background:
              "radial-gradient(closest-side, var(--color-brand-soft), transparent)",
          }}
        />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          {/* Avatar monogram */}
          <div className="relative shrink-0">
            <div
              className="flex h-20 w-20 items-center justify-center rounded-2xl text-3xl font-bold text-brand"
              style={{
                background:
                  "linear-gradient(145deg, var(--color-brand-soft), transparent)",
                border: "1px solid var(--color-brand-line)",
                boxShadow: "0 10px 40px -16px var(--color-brand)",
              }}
            >
              {initial}
            </div>
            <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-surface bg-brand">
              <span className="h-2 w-2 rounded-full bg-brand-ink" />
            </span>
          </div>

          {/* Nama + meta */}
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight text-ink">
              {user.displayName ?? user.username}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand">
                <span className="h-1.5 w-1.5 rounded-full bg-brand" />
                {user.role}
              </span>
              {user.displayName && (
                <span className="font-mono text-xs text-faint">
                  @{user.username}
                </span>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ── Grid kartu ─────────────────────────────────────────────── */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* Identitas */}
        <form
          onSubmit={saveName}
          className="fade-up card flex flex-col gap-5 p-6"
          style={{ animationDelay: "70ms" }}
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-2 text-brand">
              <Icon name="id" />
            </span>
            <h2 className="text-sm font-semibold text-ink">Identitas</h2>
          </div>

          {/* Kredensial read-only — ditampilkan sebagai info chip, bukan input mati */}
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: "Username", value: user.username },
              { label: "Role", value: user.role },
            ].map((f) => (
              <div
                key={f.label}
                className="relative rounded-xl border border-line bg-bg-soft px-3.5 py-2.5"
              >
                <p className="text-[10px] font-semibold uppercase tracking-wider text-faint">
                  {f.label}
                </p>
                <p className="mt-0.5 truncate font-mono text-sm text-muted">
                  {f.value}
                </p>
                <span className="absolute right-3 top-3 text-faint/70">
                  <Icon name="lock" className="h-3.5 w-3.5" />
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <label className="label">Nama tampilan</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Nama yang tampil di dashboard"
              className="input"
            />
            <p className="text-[11px] text-faint">
              Tampil di sidebar &amp; daftar percakapan. Kosongkan untuk pakai
              username.
            </p>
          </div>

          <StatusBanner status={nameStatus} />

          <div className="flex justify-end">
            <button disabled={savingName} className="btn-primary">
              {savingName ? "Menyimpan…" : "Simpan perubahan"}
            </button>
          </div>
        </form>

        {/* Keamanan */}
        <form
          onSubmit={savePw}
          className="fade-up card flex flex-col gap-5 p-6"
          style={{ animationDelay: "140ms" }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-2 text-brand">
                <Icon name="shield" />
              </span>
              <h2 className="text-sm font-semibold text-ink">Keamanan</h2>
            </div>
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-faint transition hover:text-ink"
            >
              <Icon name={showPw ? "eye-off" : "eye"} className="h-4 w-4" />
              {showPw ? "Sembunyikan" : "Tampilkan"}
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="label">Password saat ini</label>
            <input
              type={showPw ? "text" : "password"}
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              className="input"
            />
          </div>

          <div className="space-y-1.5">
            <label className="label">Password baru</label>
            <input
              type={showPw ? "text" : "password"}
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              placeholder="Minimal 6 karakter"
              autoComplete="new-password"
              className="input"
            />
            {newPw && <PasswordMeter value={newPw} />}
          </div>

          <div className="space-y-1.5">
            <label className="label">Ulangi password baru</label>
            <input
              type={showPw ? "text" : "password"}
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              placeholder="Ketik ulang password baru"
              autoComplete="new-password"
              className="input"
              style={
                mismatch
                  ? { borderColor: "var(--color-danger)" }
                  : undefined
              }
            />
            {mismatch && (
              <p className="flex items-center gap-1 text-[11px] text-danger">
                <Icon name="alert" className="h-3.5 w-3.5" />
                Konfirmasi belum cocok
              </p>
            )}
          </div>

          <StatusBanner status={pwStatus} />

          <div className="flex justify-end">
            <button
              disabled={savingPw || mismatch}
              className="btn-primary"
            >
              {savingPw ? "Menyimpan…" : "Ubah password"}
            </button>
          </div>
        </form>
      </div>

      <CrmKeyCard />
    </div>
  );
}

// ── Integrasi CRM (API key SmartJMP per-user, dipakai Export-to-Call) ───────
function CrmKeyCard() {
  const [hasKey, setHasKey] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        setHasKey(!!d?.user?.hasCrmApiKey);
        setUpdatedAt(d?.user?.crmApiKeyUpdatedAt ?? null);
      })
      .catch(() => undefined);
  }, []);

  async function save() {
    if (!apiKey.trim()) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/profile/crm-key", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: apiKey.trim() }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error ?? "Gagal menyimpan");
      setHasKey(true);
      setUpdatedAt(new Date().toISOString());
      setApiKey("");
      setStatus({ type: "success", msg: "API key CRM tersimpan." });
    } catch (err) {
      setStatus({ type: "error", msg: err instanceof Error ? err.message : "Gagal" });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/profile/crm-key", { method: "DELETE" });
      if (!res.ok) throw new Error("Gagal menghapus");
      setHasKey(false);
      setUpdatedAt(null);
      setStatus({ type: "success", msg: "API key CRM dihapus." });
    } catch (err) {
      setStatus({ type: "error", msg: err instanceof Error ? err.message : "Gagal" });
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/profile/crm-key/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      });
      const d = await res.json().catch(() => null);
      if (d?.valid) {
        setStatus({ type: "success", msg: "Koneksi CRM valid — key diterima." });
      } else {
        setStatus({
          type: "error",
          msg: `Key ditolak/gagal${d?.reason ? ` (${d.reason})` : ""}.`,
        });
      }
    } catch {
      setStatus({ type: "error", msg: "Gagal menguji koneksi." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fade-up card mt-6 flex flex-col gap-5 p-6"
      style={{ animationDelay: "210ms" }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-2 text-brand">
            <Icon name="key" />
          </span>
          <h2 className="text-sm font-semibold text-ink">Integrasi CRM</h2>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
            hasKey ? "bg-brand-soft text-brand" : "bg-warn-soft text-warn"
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${hasKey ? "bg-brand" : "bg-warn"}`} />
          {hasKey ? "Terpasang" : "Belum diatur"}
        </span>
      </div>

      <p className="text-[11px] text-faint">
        API key SmartJMP milik Anda untuk fitur Export-to-Call (push percakapan ke
        CRM Call). Disimpan terenkripsi &amp; tidak pernah ditampilkan kembali.
        {updatedAt && (
          <> Diperbarui {new Date(updatedAt).toLocaleString("id-ID")}.</>
        )}
      </p>

      <div className="space-y-1.5">
        <label className="label">{hasKey ? "Ganti API key" : "API key"}</label>
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={hasKey ? "Masukkan key baru untuk mengganti" : "Tempel API key CRM"}
          autoComplete="off"
          className="input"
        />
      </div>

      <StatusBanner status={status} />

      <div className="flex flex-wrap justify-end gap-2">
        {hasKey && (
          <button
            type="button"
            onClick={remove}
            disabled={busy}
            className="btn-danger"
          >
            Hapus
          </button>
        )}
        {(hasKey || apiKey.trim()) && (
          <button
            type="button"
            onClick={test}
            disabled={busy}
            className="btn-ghost"
          >
            Test koneksi
          </button>
        )}
        <button
          type="button"
          onClick={save}
          disabled={busy || !apiKey.trim()}
          className="btn-primary"
        >
          {busy ? "Menyimpan…" : "Simpan key"}
        </button>
      </div>
    </div>
  );
}
