"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { EmptyState, scoreTone } from "@/components/charts";
import { TimeRangeFilter, AgentFilter, rangeQuery } from "@/components/perf/filters";
import { Select } from "@/components/ui/select";
import ScoreCorrectDialog from "@/components/perf/score-correct-dialog";
import ScoringPromptDialog from "@/components/perf/scoring-prompt-dialog";
import type { ConversationView } from "@/lib/types";

interface ListItem {
  conversationId: string;
  botName: string;
  name: string | null;
  remoteJid: string;
  composite: number | null;
  outcome: string | null;
  summary: string | null;
  status: string;
  scoredAt: string | null;
  corrected?: boolean;
  scored: boolean;
  flags: string[];
}
interface Turn { idx: number; who: "User" | "Bot" | "Agen"; text: string; timestamp: string }
interface Detail {
  score: {
    scores: Record<string, unknown>;
    reasoning: string | null;
    status: string;
    error: string | null;
    scoredAt: string;
  } | null;
  conversation: ConversationView;
  turns: Turn[];
  segment?: { scored: number; total: number; partial: boolean };
}

const TONE_TEXT = { good: "text-brand", default: "text-ink", warn: "text-warn", bad: "text-danger" } as const;
const KPI = [
  { key: "helpfulness", label: "Membantu" },
  { key: "clarity", label: "Kejelasan" },
  { key: "politeness", label: "Kesopanan" },
  { key: "resolution", label: "Tuntas" },
] as const;
const OUTCOME_LABEL: Record<string, string> = {
  ordered: "Jadi order", quoted: "Dapat penawaran", declined: "Tidak jadi", referred: "Diteruskan",
  fizzled: "Hilang", info_only: "Cari info", awaiting: "Menunggu", unknown: "Tak yakin",
};
const FAILURE_LABEL: Record<string, string> = {
  no_followup: "Tak di-follow-up", quote_not_sent: "Penawaran tak dikirim", price_too_high: "Harga mahal",
  out_of_stock: "Stok habis", wrong_product: "Bukan produk kami", customer_ghost: "Customer hilang",
  slow_response: "Balasan lambat", other: "Lainnya",
};
const OUTCOME_OPTS = [{ value: "", label: "Semua hasil" }, ...Object.entries(OUTCOME_LABEL).map(([value, label]) => ({ value, label }))];
const STATUS_OPTS = [
  { value: "", label: "Semua status" },
  { value: "SCORED", label: "Selesai" },
  { value: "FAILED", label: "Gagal" },
];

function jidUser(jid: string): string {
  return jid.split("@")[0].split(":")[0];
}

export default function TranscriptScoreClient() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const botId = params.get("botId") || "";
  const selectedId = params.get("c") || "";
  const range = rangeQuery(params, 30);

  const [outcome, setOutcome] = useState("");
  const [status, setStatus] = useState("");
  const [flagged, setFlagged] = useState(false);
  const [unscored, setUnscored] = useState(false);
  const [q, setQ] = useState("");

  const [items, setItems] = useState<ListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [loadingList, setLoadingList] = useState(true);

  const [detail, setDetail] = useState<Detail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [scoring, setScoring] = useState(false);
  const [scoringAll, setScoringAll] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [hi, setHi] = useState<number[]>([]); // turn idx ter-highlight

  const listKey = `${range}|${botId}|${outcome}|${status}|${flagged}|${unscored}|${q}`;

  const select = useCallback(
    (id: string) => {
      const next = new URLSearchParams(params.toString());
      if (id) next.set("c", id);
      else next.delete("c");
      router.replace(`${pathname}?${next.toString()}`);
    },
    [params, pathname, router],
  );

  const fetchList = useCallback(
    (off: number, append: boolean) => {
      setLoadingList(true);
      const qs =
        `${range}&limit=30&offset=${off}` +
        (botId ? `&botId=${botId}` : "") +
        (unscored ? "&unscored=1" : (outcome ? `&outcome=${outcome}` : "") + (status ? `&status=${status}` : "") + (flagged ? "&flagged=1" : "")) +
        (q ? `&q=${encodeURIComponent(q)}` : "");
      return fetch(`/api/scoring/transcripts?${qs}`)
        .then((r) => r.json())
        .then((d) => {
          setItems((prev) => (append ? [...prev, ...(d.items ?? [])] : d.items ?? []));
          setTotal(d.total ?? 0);
          setHasMore(Boolean(d.hasMore));
          setOffset(off);
        })
        .finally(() => setLoadingList(false));
    },
    [range, botId, outcome, status, flagged, unscored, q],
  );

  useEffect(() => {
    fetchList(0, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey]);

  useEffect(() => {
    fetch("/api/auth/me").then((r) => r.json()).then((d) => setIsAdmin(d?.user?.role === "ADMIN")).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!selectedId && items.length > 0) select(items[0].conversationId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, selectedId]);

  const loadDetail = useCallback(() => {
    if (!selectedId) { setDetail(null); return; }
    setLoadingDetail(true);
    setHi([]);
    fetch(`/api/scoring/transcripts/${selectedId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setDetail(d))
      .finally(() => setLoadingDetail(false));
  }, [selectedId]);

  useEffect(() => { loadDetail(); }, [loadDetail]);

  async function score(id: string) {
    setScoring(true);
    await fetch("/api/scoring", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: id }),
    }).catch(() => undefined);
    await loadDetail();
    fetchList(offset, false);
    setScoring(false);
  }

  // Batch: nilai semua percakapan yang belum dinilai (async di server → balas cepat).
  // Refresh daftar beberapa kali agar skor yang masuk bertahap ikut tampil.
  async function scoreAll() {
    setScoringAll(true);
    const days = Math.min(30, Number(params.get("days")) || 30);
    await fetch(`/api/scoring/cron?days=${days}&limit=200&async=1`, { method: "POST" }).catch(() => undefined);
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      await fetchList(0, false);
    }
    setScoringAll(false);
  }

  const s = detail?.score?.scores ?? null;
  const composite = s ? Number(s.composite) || 0 : 0;
  const dOutcome = s && typeof s.outcome === "string" ? s.outcome : "unknown";
  const reasons = (s?.reasons ?? {}) as Record<string, { why?: string; cites?: number[] }>;
  const failure = s && typeof s.failureReason === "string" ? s.failureReason : null;
  const responseTime = s && s.responseTime != null ? Number(s.responseTime) : null;
  const summary = s && typeof s.summary === "string" ? s.summary : detail?.score?.reasoning ?? null;
  const detStatus = detail?.score?.status ?? null;

  const panelH = "max-h-[calc(100vh-11rem)]";

  const QUICK_CHIPS = [
    { label: "Semua",       active: !flagged && !unscored, action: () => { setFlagged(false); setUnscored(false); select(""); } },
    { label: "Bermasalah",  active: flagged && !unscored,  action: () => { setFlagged(true);  setUnscored(false); } },
    { label: "Belum dinilai", active: unscored,            action: () => { setUnscored(true); setFlagged(false);  select(""); } },
  ];

  return (
    <div className="flex flex-col gap-0">
      {/* ── Toolbar baris 1: judul + range + agent ── */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pb-3">
        <div>
          <h2 className="section-title">Transkrip Ter-skor</h2>
          <p className="text-xs text-muted">{total} percakapan</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <>
              <button
                onClick={() => setPromptOpen(true)}
                className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-muted transition hover:bg-surface-2 hover:text-ink"
                title="Atur prompt penilaian AI per-role"
              >
                Prompt
              </button>
              <button
                onClick={scoreAll}
                disabled={scoringAll}
                className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-muted transition hover:bg-surface-2 hover:text-ink"
                title="Nilai semua percakapan yang belum dinilai"
              >
                {scoringAll ? "Menilai…" : "Nilai semua"}
              </button>
            </>
          )}
          <AgentFilter />
          <TimeRangeFilter />
        </div>
      </div>

      {/* 2-col grid */}
      <div className="grid min-h-0 gap-3 lg:grid-cols-[260px_1fr]">

        {/* ── LEFT: list ── */}
        <section className={`flex min-h-0 flex-col gap-2 ${selectedId ? "hidden lg:flex" : "flex"}`}>
          <div className="flex flex-col gap-1.5">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama / nomor…" className="input w-full text-xs" />
            {!unscored && (
              <>
                <Select value={outcome} onChange={setOutcome} options={OUTCOME_OPTS} />
                <Select value={status} onChange={setStatus} options={STATUS_OPTS} />
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_CHIPS.map((c) => (
              <button key={c.label} onClick={c.action}
                className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${c.active ? "bg-brand text-bg" : "bg-surface-2 text-muted hover:text-ink"}`}>
                {c.label}
              </button>
            ))}
          </div>
          <div className={`card overflow-y-auto ${panelH}`}>
            {loadingList && items.length === 0 ? (
              <EmptyState label="Memuat…" />
            ) : items.length === 0 ? (
              <EmptyState label={unscored ? "Semua sudah dinilai." : "Belum ada transkrip."} />
            ) : (
              <>
                {items.map((it) => {
                  const active = it.conversationId === selectedId;
                  const tone = scoreTone(it.composite ?? 0);
                  return (
                    <button key={it.conversationId} onClick={() => select(it.conversationId)}
                      className={`flex w-full flex-col gap-1.5 border-b border-line px-3 py-3 text-left transition last:border-0 ${active ? "border-l-2 border-l-brand bg-surface-2" : "hover:bg-surface-2/50"}`}>
                      <div className="flex items-start justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold leading-snug text-ink">{it.name ?? `+${jidUser(it.remoteJid)}`}</span>
                        {it.scored ? (
                          <span className={`shrink-0 text-sm font-bold tabular-nums ${TONE_TEXT[tone]}`}>{it.composite}</span>
                        ) : (
                          <span className="shrink-0 text-[10px] text-faint">belum</span>
                        )}
                      </div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-faint">
                        {it.botName}{it.scored && it.outcome ? ` · ${OUTCOME_LABEL[it.outcome] ?? it.outcome}` : ""}
                      </p>
                      {it.summary && <p className="line-clamp-2 text-[11px] leading-relaxed text-faint">{it.summary}</p>}
                      {it.flags?.length > 0 && (
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {it.flags.map((f) => <span key={f} className="rounded-sm bg-warn-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warn">{f}</span>)}
                          {it.status === "FAILED" && <span className="rounded-sm bg-danger-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-danger">Gagal</span>}
                          {it.corrected && <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand">Koreksi</span>}
                        </div>
                      )}
                    </button>
                  );
                })}
                {hasMore && (
                  <button onClick={() => fetchList(offset + 30, true)} className="w-full py-3 text-center text-xs text-muted transition hover:bg-surface-2 hover:text-ink">Muat lebih</button>
                )}
              </>
            )}
          </div>
        </section>

        {/* ── RIGHT: skor (atas) + chat (bawah) ── */}
        <section className={`flex min-h-0 flex-col gap-3 ${selectedId ? "flex" : "hidden lg:flex"}`}>
          <button onClick={() => select("")} className="w-fit text-xs text-muted hover:text-ink lg:hidden">← Daftar</button>

          {!selectedId ? (
            <div className="card flex flex-1 items-center justify-center text-sm text-faint">Pilih percakapan dari daftar.</div>
          ) : loadingDetail || !detail ? (
            <EmptyState label="Memuat…" />
          ) : (
            <>
              {/* ── Panel skor (compact) ── */}
              <div className="card p-0 overflow-hidden">
                {/* header: nama + composite */}
                <div className="flex items-start justify-between gap-4 px-4 py-3 border-b border-line">
                  <div className="min-w-0">
                    <h3 className="truncate text-[15px] font-semibold text-ink">
                      {detail.conversation.name ?? `+${jidUser(detail.conversation.remoteJid)}`}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      {s && (
                        <span className="rounded border border-line bg-surface-2 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
                          {OUTCOME_LABEL[dOutcome] ?? dOutcome}
                        </span>
                      )}
                      {s && detail.score && (
                        <span className="text-[11px] text-faint">
                          {new Date(detail.score.scoredAt).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}
                        </span>
                      )}
                      {responseTime != null && (
                        <span className={`flex items-center gap-1 text-[10px] font-medium ${TONE_TEXT[scoreTone(responseTime)]}`}>
                          <svg className="h-3 w-3" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.5V8l2.5 1.5"/></svg>
                          Waktu {responseTime}/5
                        </span>
                      )}
                      {detail.segment?.partial && (
                        <span
                          className="rounded border border-line bg-surface-2 px-2 py-0.5 text-[10px] text-muted"
                          title="Hanya segmen terakhir percakapan yang dinilai (jeda antar-sesi >30 menit)"
                        >
                          Menilai {detail.segment.scored}/{detail.segment.total} pesan
                        </span>
                      )}
                      {detStatus === "FAILED" && <span className="text-[11px] text-danger">skor gagal</span>}
                    </div>
                  </div>
                  {s && (
                    <div className="shrink-0 text-right">
                      <p className={`text-2xl font-bold tabular-nums leading-none ${TONE_TEXT[scoreTone(composite)]}`}>
                        {composite}<span className="text-xs font-normal text-faint">/5</span>
                      </p>
                      <p className="mt-0.5 text-[9px] uppercase tracking-widest text-faint">composite</p>
                    </div>
                  )}
                </div>

                {!s ? (
                  <div className="px-4 py-3 flex items-center gap-3">
                    <p className="text-sm text-faint flex-1">Belum dinilai AI.{detail.score?.error && <span className="block text-xs text-danger mt-0.5">{detail.score.error}</span>}</p>
                    <button onClick={() => score(selectedId)} disabled={scoring} className="btn-ghost shrink-0 px-3 py-1.5 text-xs">
                      {scoring ? "Menilai…" : "Nilai dengan AI"}
                    </button>
                  </div>
                ) : (
                  <>
                    {/* KPI: 4 kolom horizontal */}
                    <div className="grid grid-cols-2 divide-x divide-y divide-line sm:grid-cols-4 sm:divide-y-0">
                      {KPI.map((c) => {
                        const v = Number(s[c.key]) || 0;
                        const r = reasons[c.key];
                        const tone = scoreTone(v);
                        const barCls = tone === "good" ? "bg-brand" : tone === "warn" ? "bg-warn" : "bg-danger";
                        return (
                          <div key={c.key} className="cursor-default px-3 py-2.5 transition hover:bg-surface-2/40"
                            onMouseEnter={() => setHi(r?.cites ?? [])} onMouseLeave={() => setHi([])}>
                            <div className="flex items-center justify-between gap-1">
                              <p className="text-[9px] font-semibold uppercase tracking-widest text-faint">{c.label}</p>
                              <p className={`text-sm font-bold tabular-nums ${TONE_TEXT[tone]}`}>{v}<span className="text-[10px] font-normal text-faint">/5</span></p>
                            </div>
                            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-2">
                              <div className={`h-full rounded-full transition-all duration-500 ${barCls}`} style={{ width: `${(v / 5) * 100}%` }} />
                            </div>
                            {r?.why && <p className="mt-1.5 line-clamp-2 text-[10px] leading-relaxed text-faint">{r.why}</p>}
                            {r?.cites?.length ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {r.cites.map((n) => <span key={n} className="rounded bg-surface px-1 py-0.5 text-[9px] text-muted ring-1 ring-line">#{n}</span>)}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>

                    {/* summary + failure + actions */}
                    {(summary || failure) && (
                      <div className="border-t border-line px-4 py-2.5 flex flex-wrap items-start gap-3">
                        {summary && (
                          <div className="flex min-w-0 flex-1 gap-2">
                            <div className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand/60" />
                            <p className="text-[11px] leading-relaxed text-faint">{summary}</p>
                          </div>
                        )}
                        {failure && (
                          <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-warn/30 bg-warn-soft px-2 py-0.5 text-[10px] text-warn">⚠ {FAILURE_LABEL[failure] ?? failure}</span>
                        )}
                      </div>
                    )}
                    <div className="border-t border-line px-4 py-2 flex gap-2">
                      <button onClick={() => score(selectedId)} disabled={scoring} className="btn-ghost px-3 py-1.5 text-xs">
                        {scoring ? "Menilai…" : "Skor ulang"}
                      </button>
                      {isAdmin && <button onClick={() => setCorrecting(true)} className="btn-ghost px-3 py-1.5 text-xs">Koreksi</button>}
                    </div>
                  </>
                )}
              </div>

              {/* ── Chat transcript ── */}
              <div className="card flex flex-1 flex-col overflow-hidden" style={{ maxHeight: "calc(100vh - 26rem)" }}>
                <div className="flex-1 space-y-2 overflow-y-auto p-3">
                  {detail.turns.length === 0 ? (
                    <EmptyState label="Tidak ada pesan." />
                  ) : (
                    detail.turns.map((t) => {
                      const out = t.who !== "User";
                      const lit = hi.includes(t.idx);
                      const label = t.who === "Agen" ? "Agen (CS)" : t.who === "Bot" ? "Bot" : "Pelanggan";
                      return (
                        <div key={t.idx} className={`flex ${out ? "justify-end" : "justify-start"}`}>
                          <div className={`max-w-[78%] rounded-xl px-3 py-2 text-[13px] transition ${out ? (t.who === "Agen" ? "bg-warn-soft" : "bg-brand/15") : "bg-surface-2"} ${lit ? "ring-2 ring-warn" : ""}`}>
                            <div className="mb-0.5 flex items-center justify-between gap-3 text-[10px] text-faint">
                              <span>#{t.idx} · {label}</span>
                              <span>{new Date(t.timestamp).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</span>
                            </div>
                            <p className="whitespace-pre-wrap break-words text-ink">{t.text}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {correcting && detail?.score && (
        <ScoreCorrectDialog
          conversationId={selectedId}
          initial={{
            helpfulness: Number(detail.score.scores.helpfulness) || 0,
            clarity: Number(detail.score.scores.clarity) || 0,
            politeness: Number(detail.score.scores.politeness) || 0,
            resolution: Number(detail.score.scores.resolution) || 0,
          }}
          onClose={() => setCorrecting(false)}
          onSaved={() => { loadDetail(); fetchList(offset, false); }}
        />
      )}

      {promptOpen && <ScoringPromptDialog onClose={() => setPromptOpen(false)} />}
    </div>
  );
}
