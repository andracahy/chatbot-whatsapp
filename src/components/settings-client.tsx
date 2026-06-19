"use client";

import { useEffect, useState } from "react";

interface BotOpt {
  id: string;
  name: string;
}
interface AccessEntry {
  id: string;
  identifier: string;
  scope: "GLOBAL" | "PER_BOT";
  botId: string | null;
  note: string | null;
}

export default function SettingsClient({ bots }: { bots: BotOpt[] }) {
  const [entries, setEntries] = useState<AccessEntry[]>([]);
  const [identifier, setIdentifier] = useState("");

  useEffect(() => {
    fetch("/api/access-control")
      .then((r) => r.json())
      .then((d) => setEntries(d.entries ?? []));
  }, []);

  async function addEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!identifier.trim()) return;
    const res = await fetch("/api/access-control", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: identifier.trim(), scope: "GLOBAL" }),
    });
    const d = await res.json();
    if (!res.ok) return alert(d.error ?? "Gagal");
    setEntries((prev) => [d.entry, ...prev]);
    setIdentifier("");
  }

  async function delGroup(ids: string[]) {
    await Promise.all(
      ids.map((id) =>
        fetch(`/api/access-control/${id}`, { method: "DELETE" }),
      ),
    );
    setEntries((prev) => prev.filter((x) => !ids.includes(x.id)));
  }

  // Gabungkan entri yang berasal dari satu blokir (LID + PN punya note/scope/bot
  // sama) jadi satu baris. Entri tanpa note (input manual) tetap berdiri sendiri.
  const blockRows: {
    key: string;
    label: string;
    scope: "GLOBAL" | "PER_BOT";
    botId: string | null;
    ids: string[];
  }[] = [];
  const rowIndex = new Map<string, number>();
  for (const e of entries) {
    const key = e.note ? `${e.scope}|${e.botId ?? ""}|${e.note}` : `id:${e.id}`;
    const at = rowIndex.get(key);
    if (at != null) {
      blockRows[at].ids.push(e.id);
    } else {
      rowIndex.set(key, blockRows.length);
      blockRows.push({
        key,
        label: e.note ?? e.identifier,
        scope: e.scope,
        botId: e.botId,
        ids: [e.id],
      });
    }
  }
  const botName = (id: string | null) =>
    bots.find((b) => b.id === id)?.name ?? "bot terhapus";

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          Pengaturan
        </h1>
        <p className="mt-1 text-sm text-muted">
          Nomor yang diblokir tidak akan dibalas bot — pesan tetap tercatat.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="section-title">Daftar Blokir</h2>
        <form onSubmit={addEntry} className="flex flex-wrap gap-2">
          <input
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="Nomor (mis. 628123456789)"
            className="input flex-1"
          />
          <button className="btn-danger bg-danger-soft">Blokir</button>
        </form>
        <div className="card overflow-hidden">
          {blockRows.length === 0 ? (
            <p className="p-4 text-sm text-faint">Belum ada entri.</p>
          ) : (
            blockRows.map((r) => (
              <div
                key={r.key}
                className="flex items-center justify-between border-b border-line px-4 py-2.5 last:border-0"
              >
                <span className="flex items-center gap-2 text-sm">
                  <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger">
                    Blokir
                  </span>
                  <span className="font-mono text-muted">{r.label}</span>
                  <span className="text-xs text-faint">
                    {r.scope === "GLOBAL"
                      ? "· semua bot"
                      : `· ${botName(r.botId)}`}
                  </span>
                </span>
                <button
                  onClick={() => delGroup(r.ids)}
                  className="text-xs text-danger hover:underline"
                >
                  Hapus
                </button>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
