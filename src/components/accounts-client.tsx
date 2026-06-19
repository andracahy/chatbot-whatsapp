"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Select } from "@/components/ui/select";

const createUserSchema = z.object({
  username: z.string().min(1, "Username wajib diisi"),
  displayName: z.string().optional(),
  password: z.string().min(6, "Minimal 6 karakter"),
  role: z.enum(["ADMIN", "OPERATOR"]),
  allBots: z.boolean(),
  allowedBots: z.array(z.string()),
  allPages: z.boolean(),
  allowedPages: z.array(z.string()),
});
type CreateUserFields = z.infer<typeof createUserSchema>;

interface UserRow {
  id: string;
  username: string;
  displayName: string | null;
  role: "ADMIN" | "OPERATOR";
  isActive: boolean;
  allBotsAccess: boolean;
  allowedBots: string[];
  allPagesAccess: boolean;
  allowedPages: string[];
  lastLoginAt: string | null;
}

const PAGE_OPTS = [
  { slug: "dashboard", label: "Dashboard" },
  { slug: "bots", label: "Bot" },
  { slug: "chat", label: "Percakapan" },
  { slug: "export-call", label: "Export Call" },
  { slug: "performance", label: "Performa" },
] as const;

interface BotOpt {
  id: string;
  name: string;
}

const ROLE_OPTS = [
  { value: "OPERATOR", label: "Operator" },
  { value: "ADMIN", label: "Admin" },
];

// ── Komponen UI bersama ────────────────────────────────────────────────────

function CheckIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

/** Pill yang menyala hijau saat aktif — pengganti checkbox native. */
function ChipToggle({
  checked,
  onClick,
  children,
}: {
  checked: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={checked}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
        checked
          ? "border-brand-line bg-brand-soft text-brand"
          : "border-line bg-surface-2 text-muted hover:border-line-strong hover:text-ink"
      }`}
    >
      <span
        className={`flex h-4 w-4 items-center justify-center rounded-[5px] border transition ${
          checked
            ? "border-brand bg-brand text-brand-ink"
            : "border-line-strong text-transparent"
        }`}
      >
        <CheckIcon />
      </span>
      {children}
    </button>
  );
}

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      aria-pressed={checked}
      className="flex items-center gap-2.5"
    >
      <span
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
          checked ? "bg-brand shadow-[0_0_12px_-3px_var(--color-brand)]" : "bg-surface-3"
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
            checked ? "left-[18px]" : "left-0.5"
          }`}
        />
      </span>
      <span className="text-sm text-muted">{label}</span>
    </button>
  );
}

/** Kerangka modal seragam: aksen atas, header ber-ikon, body scroll, footer. */
function ModalShell({
  icon,
  title,
  subtitle,
  onClose,
  locked,
  children,
  footer,
}: {
  icon: React.ReactNode;
  title: React.ReactNode;
  subtitle?: string;
  onClose: () => void;
  locked?: boolean;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div
      className="modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={() => !locked && onClose()}
    >
      <div
        className="modal-pop card flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden p-0 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full shrink-0 bg-gradient-to-r from-brand/0 via-brand to-brand/0" />
        <div className="flex shrink-0 items-center gap-3 px-5 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand ring-1 ring-brand-line">
            {icon}
          </span>
          <div className="min-w-0">
            <h2 className="font-semibold leading-tight text-ink">{title}</h2>
            {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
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
          {children}
        </div>
        <div className="flex shrink-0 justify-end gap-2 border-t border-line bg-bg-soft/50 px-5 py-4">
          {footer}
        </div>
      </div>
    </div>
  );
}

/** Blok hak-akses (bot + halaman) yang dipakai create & edit. */
function AccessFields({
  allBots,
  onAllBots,
  bots,
  allowedBots,
  onToggleBot,
  allPages,
  onAllPages,
  allowedPages,
  onTogglePage,
}: {
  allBots: boolean;
  onAllBots: (v: boolean) => void;
  bots: BotOpt[];
  allowedBots: string[];
  onToggleBot: (id: string) => void;
  allPages: boolean;
  onAllPages: (v: boolean) => void;
  allowedPages: string[];
  onTogglePage: (slug: string) => void;
}) {
  return (
    <div className="subpanel space-y-3.5 p-4">
      <p className="section-title">Hak Akses</p>

      <Switch checked={allBots} onChange={onAllBots} label="Akses semua bot" />
      {!allBots && (
        <div className="flex flex-wrap gap-2">
          {bots.length === 0 && (
            <span className="text-xs text-faint">Belum ada bot.</span>
          )}
          {bots.map((b) => (
            <ChipToggle
              key={b.id}
              checked={allowedBots.includes(b.id)}
              onClick={() => onToggleBot(b.id)}
            >
              {b.name}
            </ChipToggle>
          ))}
        </div>
      )}

      <div className="space-y-3 border-t border-line pt-3.5">
        <Switch
          checked={allPages}
          onChange={onAllPages}
          label="Akses semua halaman"
        />
        {!allPages && (
          <div className="flex flex-wrap gap-2">
            {PAGE_OPTS.map((p) => (
              <ChipToggle
                key={p.slug}
                checked={allowedPages.includes(p.slug)}
                onClick={() => onTogglePage(p.slug)}
              >
                {p.label}
              </ChipToggle>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function AccountsClient({
  bots,
  currentUserId,
}: {
  bots: BotOpt[];
  currentUserId: string;
}) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset: resetCreateForm,
    formState: { errors: createErrors, isSubmitting: creating },
  } = useForm<CreateUserFields>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { username: "", displayName: "", password: "", role: "OPERATOR", allBots: true, allowedBots: [], allPages: true, allowedPages: [] },
  });
  const role = watch("role");
  const allBots = watch("allBots");
  const allowedBots = watch("allowedBots");
  const allPages = watch("allPages");
  const allowedPages = watch("allowedPages");

  useEffect(() => {
    fetch("/api/users")
      .then((r) => r.json())
      .then((d) => setUsers(d.users ?? []))
      .finally(() => setLoading(false));
  }, []);

  async function onCreate(data: CreateUserFields) {
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: data.username.trim(),
          displayName: data.displayName?.trim() || undefined,
          password: data.password,
          role: data.role,
          allBotsAccess: data.role === "ADMIN" ? true : data.allBots,
          allowedBots: data.role === "OPERATOR" && !data.allBots ? data.allowedBots : [],
          allPagesAccess: data.role === "ADMIN" ? true : data.allPages,
          allowedPages: data.role === "OPERATOR" && !data.allPages ? data.allowedPages : [],
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Gagal membuat user");
      setUsers((prev) => [...prev, d.user]);
      resetCreateForm();
      setShowCreate(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal");
    }
  }

  async function patch(id: string, body: Record<string, unknown>) {
    const res = await fetch(`/api/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await res.json();
    if (!res.ok) {
      alert(d.error ?? "Gagal");
      return;
    }
    setUsers((prev) => prev.map((u) => (u.id === id ? d.user : u)));
  }

  async function onDelete(u: UserRow) {
    if (!confirm(`Hapus user "${u.username}"?`)) return;
    const res = await fetch(`/api/users/${u.id}`, { method: "DELETE" });
    if (res.ok) setUsers((prev) => prev.filter((x) => x.id !== u.id));
    else alert((await res.json()).error ?? "Gagal");
  }

  function toggleCreateBot(id: string) {
    setValue(
      "allowedBots",
      allowedBots.includes(id)
        ? allowedBots.filter((x) => x !== id)
        : [...allowedBots, id],
    );
  }

  function toggleCreatePage(slug: string) {
    setValue(
      "allowedPages",
      allowedPages.includes(slug)
        ? allowedPages.filter((x) => x !== slug)
        : [...allowedPages, slug],
    );
  }

  return (
    <>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Akun Pengguna
            </h1>
            <p className="mt-1 text-sm text-muted">
              Kelola admin & operator beserta hak aksesnya.
            </p>
          </div>
          <button onClick={() => setShowCreate(true)} className="btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Tambah User
          </button>
        </div>

        {/* Daftar user */}
        <div className="card overflow-hidden">
          {loading ? (
            <p className="p-4 text-sm text-faint">Memuat…</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">User</th>
                  <th className="px-4 py-2.5 font-medium">Role</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Login terakhir</th>
                  <th className="px-4 py-2.5"></th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <span className="font-medium text-ink">{u.username}</span>
                      {u.displayName && (
                        <span className="block text-xs text-muted">
                          {u.displayName}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          u.role === "ADMIN"
                            ? "bg-info-soft text-info"
                            : "bg-surface-3 text-muted"
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs ${u.isActive ? "text-brand" : "text-danger"}`}
                      >
                        {u.isActive ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">
                      {u.lastLoginAt
                        ? new Date(u.lastLoginAt).toLocaleString("id-ID")
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.id !== currentUserId && (
                        <span className="flex justify-end gap-3">
                          <button
                            onClick={() => setEditing(u)}
                            className="text-xs text-brand hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => patch(u.id, { isActive: !u.isActive })}
                            className="text-xs text-muted hover:text-ink hover:underline"
                          >
                            {u.isActive ? "Nonaktifkan" : "Aktifkan"}
                          </button>
                          <button
                            onClick={() => onDelete(u)}
                            className="text-xs text-danger hover:underline"
                          >
                            Hapus
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleSubmit(onCreate)} className="contents">
          <ModalShell
            locked={creating}
            onClose={() => setShowCreate(false)}
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M19 8v6M22 11h-6" />
              </svg>
            }
            title="Tambah User Baru"
            subtitle="Buat akun admin atau operator"
            footer={
              <>
                <button type="button" onClick={() => setShowCreate(false)} className="btn-ghost">
                  Batal
                </button>
                <button type="submit" disabled={creating} className="btn-primary">
                  {creating ? "Membuat…" : "Buat User"}
                </button>
              </>
            }
          >
            <div className="space-y-1.5">
              <label className="label">Username</label>
              <input autoFocus {...register("username")} placeholder="mis. operator1" className="input" />
              {createErrors.username && (
                <p className="text-xs text-danger">{createErrors.username.message}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <label className="label">Nama tampilan (opsional)</label>
              <input {...register("displayName")} placeholder="mis. Budi Santoso" className="input" />
              <p className="text-[11px] text-faint">
                Tampil di sidebar &amp; daftar. Kosongkan untuk pakai username.
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="label">Password</label>
              <input type="password" {...register("password")} placeholder="Minimal 6 karakter" className="input" />
              {createErrors.password && (
                <p className="text-xs text-danger">{createErrors.password.message}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <label className="label">Role</label>
              <Select
                value={role}
                onChange={(v) => setValue("role", v as "ADMIN" | "OPERATOR")}
                options={ROLE_OPTS}
              />
            </div>

            {role === "OPERATOR" && (
              <AccessFields
                allBots={allBots}
                onAllBots={(v) => setValue("allBots", v)}
                bots={bots}
                allowedBots={allowedBots}
                onToggleBot={toggleCreateBot}
                allPages={allPages}
                onAllPages={(v) => setValue("allPages", v)}
                allowedPages={allowedPages}
                onTogglePage={toggleCreatePage}
              />
            )}
          </ModalShell>
        </form>
      )}

      {editing && (
        <EditUserModal
          user={editing}
          bots={bots}
          onClose={() => setEditing(null)}
          onSave={async (body) => {
            await patch(editing.id, body);
            setEditing(null);
          }}
        />
      )}
    </>
  );
}

function EditUserModal({
  user,
  bots,
  onClose,
  onSave,
}: {
  user: UserRow;
  bots: BotOpt[];
  onClose: () => void;
  onSave: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [username, setUsername] = useState(user.username);
  const [displayName, setDisplayName] = useState(user.displayName ?? "");
  const [role, setRole] = useState(user.role);
  const [isActive, setIsActive] = useState(user.isActive);
  const [allBots, setAllBots] = useState(user.allBotsAccess);
  const [allowedBots, setAllowedBots] = useState<string[]>(user.allowedBots);
  const [allPages, setAllPages] = useState(user.allPagesAccess);
  const [allowedPages, setAllowedPages] = useState<string[]>(user.allowedPages);
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);

  function toggle(list: string[], v: string): string[] {
    return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  }

  async function submit() {
    setSaving(true);
    try {
      await onSave({
        ...(username.trim() && username.trim() !== user.username
          ? { username: username.trim() }
          : {}),
        displayName: displayName.trim() || null,
        role,
        isActive,
        allBotsAccess: role === "ADMIN" ? true : allBots,
        allowedBots: role === "OPERATOR" && !allBots ? allowedBots : [],
        allPagesAccess: role === "ADMIN" ? true : allPages,
        allowedPages: role === "OPERATOR" && !allPages ? allowedPages : [],
        ...(newPassword ? { password: newPassword } : {}),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell
      locked={saving}
      onClose={onClose}
      icon={
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      }
      title={
        <span>
          Edit · <span className="text-brand">{user.username}</span>
        </span>
      }
      subtitle="Ubah identitas & hak akses"
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-ghost">
            Batal
          </button>
          <button onClick={submit} disabled={saving} className="btn-primary">
            {saving ? "Menyimpan…" : "Simpan"}
          </button>
        </>
      }
    >
      <div className="space-y-1.5">
        <label className="label">Username</label>
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Username login"
          className="input"
        />
        <p className="text-[11px] text-faint">
          Dipakai untuk login. Minimal 3 karakter, harus unik.
        </p>
      </div>

      <div className="space-y-1.5">
        <label className="label">Nama tampilan</label>
        <input
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Kosongkan untuk pakai username"
          className="input"
        />
      </div>

      <div className="flex items-end gap-3">
        <div className="flex-1 space-y-1.5">
          <label className="label">Role</label>
          <Select
            value={role}
            onChange={(v) => setRole(v as "ADMIN" | "OPERATOR")}
            options={ROLE_OPTS}
          />
        </div>
        <div className="pb-2.5">
          <Switch checked={isActive} onChange={setIsActive} label="Aktif" />
        </div>
      </div>

      {role === "OPERATOR" && (
        <AccessFields
          allBots={allBots}
          onAllBots={setAllBots}
          bots={bots}
          allowedBots={allowedBots}
          onToggleBot={(id) => setAllowedBots((p) => toggle(p, id))}
          allPages={allPages}
          onAllPages={setAllPages}
          allowedPages={allowedPages}
          onTogglePage={(slug) => setAllowedPages((x) => toggle(x, slug))}
        />
      )}

      <div className="space-y-1.5">
        <label className="label">Reset password</label>
        <input
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="Kosongkan jika tidak diubah"
          className="input"
        />
      </div>
    </ModalShell>
  );
}
