"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Select } from "@/components/ui/select";

const createUserSchema = z.object({
  username: z.string().min(1, "Username wajib diisi"),
  password: z.string().min(6, "Minimal 6 karakter"),
  role: z.enum(["ADMIN", "OPERATOR"]),
  allBots: z.boolean(),
  allowedBots: z.array(z.string()),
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
  allowedPages: string[];
  lastLoginAt: string | null;
}

const PAGE_OPTS = [
  { slug: "dashboard", label: "Dashboard" },
  { slug: "bots", label: "Bot" },
  { slug: "chat", label: "Percakapan" },
  { slug: "performance", label: "Performa" },
] as const;

interface BotOpt {
  id: string;
  name: string;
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
    defaultValues: { username: "", password: "", role: "OPERATOR", allBots: true, allowedBots: [] },
  });
  const role = watch("role");
  const allBots = watch("allBots");
  const allowedBots = watch("allowedBots");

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
          password: data.password,
          role: data.role,
          allBotsAccess: data.role === "ADMIN" ? true : data.allBots,
          allowedBots: data.role === "OPERATOR" && !data.allBots ? data.allowedBots : [],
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
        <div
          className="modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => !creating && setShowCreate(false)}
        >
          <form
            onSubmit={handleSubmit(onCreate)}
            onClick={(e) => e.stopPropagation()}
            className="modal-pop card max-h-[90vh] w-full max-w-md overflow-y-auto p-0 shadow-2xl"
          >
            {/* Aksen atas */}
            <div className="h-1 w-full bg-gradient-to-r from-brand/0 via-brand to-brand/0" />

            <div className="flex items-center gap-3 px-5 py-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand ring-1 ring-brand-line">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M19 8v6M22 11h-6" />
                </svg>
              </span>
              <div className="min-w-0">
                <h2 className="font-semibold leading-tight text-ink">
                  Tambah User Baru
                </h2>
                <p className="text-xs text-muted">
                  Buat akun admin atau operator
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-faint transition hover:bg-surface-2 hover:text-ink"
                aria-label="Tutup"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 border-t border-line px-5 py-5">
              <div className="space-y-1.5">
                <label className="label">Username</label>
                <input
                  autoFocus
                  {...register("username")}
                  placeholder="mis. operator1"
                  className="input"
                />
                {createErrors.username && (
                  <p className="text-xs text-danger">{createErrors.username.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <label className="label">Password</label>
                <input
                  type="password"
                  {...register("password")}
                  placeholder="Minimal 6 karakter"
                  className="input"
                />
                {createErrors.password && (
                  <p className="text-xs text-danger">{createErrors.password.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <label className="label">Role</label>
                <Select
                  value={role}
                  onChange={(v) => setValue("role", v as "ADMIN" | "OPERATOR")}
                  options={[
                    { value: "OPERATOR", label: "Operator" },
                    { value: "ADMIN", label: "Admin" },
                  ]}
                />
              </div>

              {role === "OPERATOR" && (
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm text-muted">
                    <input
                      type="checkbox"
                      checked={allBots}
                      onChange={(e) => setValue("allBots", e.target.checked)}
                      className="accent-brand"
                    />
                    Akses semua bot
                  </label>
                  {!allBots && (
                    <div className="flex flex-wrap gap-2">
                      {bots.map((b) => (
                        <label
                          key={b.id}
                          className="flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-xs text-muted"
                        >
                          <input
                            type="checkbox"
                            checked={allowedBots.includes(b.id)}
                            onChange={(e) =>
                              setValue(
                                "allowedBots",
                                e.target.checked
                                  ? [...allowedBots, b.id]
                                  : allowedBots.filter((x) => x !== b.id),
                              )
                            }
                            className="accent-brand"
                          />
                          {b.name}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-line bg-bg-soft/50 px-5 py-4">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="btn-ghost"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={creating}
                className="btn-primary"
              >
                {creating ? "Membuat…" : "Buat User"}
              </button>
            </div>
          </form>
        </div>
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
  const [role, setRole] = useState(user.role);
  const [isActive, setIsActive] = useState(user.isActive);
  const [allBots, setAllBots] = useState(user.allBotsAccess);
  const [allowedBots, setAllowedBots] = useState<string[]>(user.allowedBots);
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
        role,
        isActive,
        allBotsAccess: role === "ADMIN" ? true : allBots,
        allowedBots: role === "OPERATOR" && !allBots ? allowedBots : [],
        allowedPages: role === "ADMIN" ? [] : allowedPages,
        ...(newPassword ? { password: newPassword } : {}),
      });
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
        className="modal-pop card max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-semibold text-ink">
          Edit · <span className="text-brand">{user.username}</span>
        </h2>

        <div className="grid grid-cols-2 gap-3">
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as "ADMIN" | "OPERATOR")}
            className="input"
          >
            <option value="OPERATOR">Operator</option>
            <option value="ADMIN">Admin</option>
          </select>
          <label className="flex items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="accent-brand"
            />
            Aktif
          </label>
        </div>

        {role === "OPERATOR" && (
          <>
            <label className="flex items-center gap-2 text-sm text-muted">
              <input
                type="checkbox"
                checked={allBots}
                onChange={(e) => setAllBots(e.target.checked)}
                className="accent-brand"
              />
              Akses semua bot
            </label>
            {!allBots && (
              <div className="flex flex-wrap gap-2">
                {bots.map((b) => (
                  <label
                    key={b.id}
                    className="flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-xs text-muted"
                  >
                    <input
                      type="checkbox"
                      checked={allowedBots.includes(b.id)}
                      onChange={() => setAllowedBots((p) => toggle(p, b.id))}
                      className="accent-brand"
                    />
                    {b.name}
                  </label>
                ))}
              </div>
            )}
            <div className="space-y-1">
              <p className="text-xs text-faint">
                Halaman yang boleh diakses (kosong = semua)
              </p>
              <div className="flex flex-wrap gap-2">
                {PAGE_OPTS.map((p) => (
                  <label
                    key={p.slug}
                    className="flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-xs text-muted"
                  >
                    <input
                      type="checkbox"
                      checked={allowedPages.includes(p.slug)}
                      onChange={() => setAllowedPages((x) => toggle(x, p.slug))}
                      className="accent-brand"
                    />
                    {p.label}
                  </label>
                ))}
              </div>
            </div>
          </>
        )}

        <input
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="Reset password (opsional)"
          className="input"
        />

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="btn-ghost">
            Batal
          </button>
          <button onClick={submit} disabled={saving} className="btn-primary">
            {saving ? "Menyimpan…" : "Simpan"}
          </button>
        </div>
      </div>
    </div>
  );
}
