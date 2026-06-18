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
interface KnowledgeChunk {
  id: string;
  botId: string | null;
  source: string;
  content: string;
}

export default function SettingsClient({ bots }: { bots: BotOpt[] }) {
  const [entries, setEntries] = useState<AccessEntry[]>([]);
  const [chunks, setChunks] = useState<KnowledgeChunk[]>([]);

  // access control form
  const [identifier, setIdentifier] = useState("");

  // knowledge form
  const [source, setSource] = useState("");
  const [text, setText] = useState("");
  const [kbBot, setKbBot] = useState<string>("");
  const [ingesting, setIngesting] = useState(false);

  useEffect(() => {
    fetch("/api/access-control")
      .then((r) => r.json())
      .then((d) => setEntries(d.entries ?? []));
    fetch("/api/knowledge")
      .then((r) => r.json())
      .then((d) => setChunks(d.chunks ?? []));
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

  async function addKnowledge(e: React.FormEvent) {
    e.preventDefault();
    if (!source.trim() || !text.trim()) return;
    setIngesting(true);
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: source.trim(),
          text: text.trim(),
          botId: kbBot || null,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Gagal ingest");
      // refresh daftar
      const list = await fetch("/api/knowledge").then((r) => r.json());
      setChunks(list.chunks ?? []);
      setSource("");
      setText("");
      alert(`Tersimpan ${d.chunks} potongan.`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal");
    } finally {
      setIngesting(false);
    }
  }

  async function delChunk(id: string) {
    await fetch(`/api/knowledge/${id}`, { method: "DELETE" });
    setChunks((prev) => prev.filter((x) => x.id !== id));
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
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          Pengaturan
        </h1>
        <p className="mt-1 text-sm text-muted">
          Atur daftar blokir & basis pengetahuan AI.
        </p>
      </div>

      {/* Access control */}
      <section className="space-y-3">
        <h2 className="section-title">Daftar Blokir (Blacklist)</h2>
        <p className="text-xs text-muted">
          Nomor dalam daftar ini diblokir — bot tidak akan membalas. Pesan tetap
          tercatat.
        </p>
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

      {/* Knowledge base */}
      <section className="space-y-3">
        <h2 className="section-title">Knowledge Base (RAG)</h2>
        <p className="text-xs text-muted">
          Teks akan dipotong & di-embed untuk konteks jawaban AI. Aktifkan
          dengan env{" "}
          <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-brand">
            AI_RAG_ENABLED=true
          </code>{" "}
          + model embedding.
        </p>
        <form onSubmit={addKnowledge} className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <input
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="Judul/sumber (mis. FAQ Produk)"
              className="input flex-1"
            />
            <select
              value={kbBot}
              onChange={(e) => setKbBot(e.target.value)}
              className="input w-auto"
            >
              <option value="">Semua bot (global)</option>
              {bots.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            placeholder="Tempel teks pengetahuan di sini…"
            className="input resize-none"
          />
          <button disabled={ingesting} className="btn-primary">
            {ingesting ? "Memproses…" : "Tambah ke Knowledge"}
          </button>
        </form>
        <div className="card overflow-hidden">
          {chunks.length === 0 ? (
            <p className="p-4 text-sm text-faint">Belum ada dokumen.</p>
          ) : (
            chunks.map((c) => (
              <div
                key={c.id}
                className="flex items-start justify-between gap-3 border-b border-line px-4 py-2.5 last:border-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">
                    {c.source}{" "}
                    <span className="text-xs text-faint">
                      {c.botId ? "" : "· global"}
                    </span>
                  </p>
                  <p className="truncate text-xs text-muted">{c.content}</p>
                </div>
                <button
                  onClick={() => delChunk(c.id)}
                  className="shrink-0 text-xs text-danger hover:underline"
                >
                  Hapus
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Prompt penilaian AI per-role */}
      <ScoringPromptSection />
    </div>
  );
}

const PROMPT_ROLES = [
  { value: "SALES", label: "Sales" },
  { value: "SUPPORT", label: "Support" },
  { value: "ADMIN", label: "Admin" },
  { value: "SALES_INTERNAL", label: "Sales Internal" },
];

function ScoringPromptSection() {
  const [role, setRole] = useState("SALES");
  const [prompt, setPrompt] = useState("");
  const [version, setVersion] = useState(0);
  const [isDefault, setIsDefault] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/scoring/prompt?role=${role}`)
      .then((r) => r.json())
      .then((d) => {
        setPrompt(d.systemPrompt ?? "");
        setVersion(d.version ?? 0);
        setIsDefault(Boolean(d.isDefault));
      })
      .catch(() => undefined);
  }, [role]);

  async function save() {
    setSaving(true);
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
      alert("Prompt tersimpan.");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3">
      <h2 className="section-title">Prompt Penilaian AI</h2>
      <p className="text-xs text-muted">
        Persona/rubrik penilaian per-role bot. Format output JSON dikunci sistem; ini hanya
        mengatur fokus penilaian. {isDefault ? "(memakai default)" : `(v${version})`}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select value={role} onChange={(e) => setRole(e.target.value)} className="input w-auto">
          {PROMPT_ROLES.map((r) => (
            <option key={r.value} value={r.value}>{r.label}</option>
          ))}
        </select>
      </div>
      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        rows={5}
        className="input resize-none"
        placeholder="Persona & fokus penilaian untuk role ini…"
      />
      <button disabled={saving || prompt.trim().length < 10} onClick={save} className="btn-primary">
        {saving ? "Menyimpan…" : "Simpan Prompt"}
      </button>
    </section>
  );
}
