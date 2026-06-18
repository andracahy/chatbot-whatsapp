"use client";

import { useState } from "react";

export default function ProfileClient({
  user,
}: {
  user: { username: string; displayName: string | null; role: string };
}) {
  const [displayName, setDisplayName] = useState(user.displayName ?? "");
  const [savingName, setSavingName] = useState(false);

  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [savingPw, setSavingPw] = useState(false);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setSavingName(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: displayName.trim() || null }),
      });
      if (!res.ok) throw new Error("Gagal menyimpan");
      alert("Nama tampilan tersimpan.");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal");
    } finally {
      setSavingName(false);
    }
  }

  async function savePw(e: React.FormEvent) {
    e.preventDefault();
    if (newPw.length < 6) return alert("Password baru minimal 6 karakter");
    if (newPw !== confirmPw) return alert("Konfirmasi password tidak cocok");
    setSavingPw(true);
    try {
      const res = await fetch("/api/profile/password", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Gagal");
      setCurrentPw("");
      setNewPw("");
      setConfirmPw("");
      alert("Password diperbarui.");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal");
    } finally {
      setSavingPw(false);
    }
  }

  const card = "card space-y-4 p-5 max-w-md";

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          Profil Saya
        </h1>
        <p className="mt-1 text-sm text-muted">
          Perbarui identitas & kata sandi akun.
        </p>
      </div>

      <form onSubmit={saveName} className={card}>
        <h2 className="text-sm font-semibold text-ink">Identitas</h2>
        <div className="space-y-1.5">
          <label className="label">Username</label>
          <input
            value={user.username}
            disabled
            className="input cursor-not-allowed opacity-60"
          />
        </div>
        <div className="space-y-1.5">
          <label className="label">Role</label>
          <input
            value={user.role}
            disabled
            className="input cursor-not-allowed opacity-60"
          />
        </div>
        <div className="space-y-1.5">
          <label className="label">Nama tampilan</label>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="input"
          />
        </div>
        <button disabled={savingName} className="btn-primary">
          {savingName ? "Menyimpan…" : "Simpan"}
        </button>
      </form>

      <form onSubmit={savePw} className={card}>
        <h2 className="text-sm font-semibold text-ink">Ganti Password</h2>
        <input
          type="password"
          value={currentPw}
          onChange={(e) => setCurrentPw(e.target.value)}
          placeholder="Password lama"
          className="input"
        />
        <input
          type="password"
          value={newPw}
          onChange={(e) => setNewPw(e.target.value)}
          placeholder="Password baru (min 6)"
          className="input"
        />
        <input
          type="password"
          value={confirmPw}
          onChange={(e) => setConfirmPw(e.target.value)}
          placeholder="Ulangi password baru"
          className="input"
        />
        {newPw && confirmPw && newPw !== confirmPw && (
          <p className="text-xs text-warn">Konfirmasi belum cocok</p>
        )}
        <button disabled={savingPw} className="btn-primary">
          {savingPw ? "Menyimpan…" : "Ubah Password"}
        </button>
      </form>
    </div>
  );
}
