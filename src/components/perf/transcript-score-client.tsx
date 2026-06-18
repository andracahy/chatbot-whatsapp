"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { EmptyState, scoreTone } from "@/components/charts";
import { TimeRangeFilter, AgentFilter, rangeQuery } from "@/components/perf/filters";
import { Select } from "@/components/ui/select";
import ScoreCorrectDialog from "@/components/perf/score-correct-dialog";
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
interface Turn { idx: number; who: "User" | "Bot"; text: string; timestamp: string }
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

  const s = detail?.score?.scores ?? null;
  const composite = s ? Number(s.composite) || 0 : 0;
  const dOutcome = s && typeof s.outcome === "string" ? s.outcome : "unknown";
  const reasons = (s?.reasons ?? {}) as Record<string, { why?: string; cites?: number[] }>;
  const failure = s && typeof s.failureReason === "string" ? s.failureReason : null;
  const responseTime = s && s.responseTime != null ? Number(s.responseTime) : null;
  const summary = s && typeof s.summary === "string" ? s.summary : detail?.score?.reasoning ?? null;
  const detStatus = detail?.score?.status ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h2 className="section-title">Transkrip Ter-skor</h2>
          <p className="text-xs text-muted">{total} percakapan{unscored ? " belum dinilai" : " dinilai"}</p>
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama / nomor" className="input w-44" />
        {!unscored && (
          <>
            <div className="w-36"><Select value={outcome} onChange={setOutcome} options={OUTCOME_OPTS} /></div>
            <div className="w-32"><Select value={status} onChange={setStatus} options={STATUS_OPTS} /></div>
            <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-muted">
              <input type="checkbox" checked={flagged} onChange={(e) => setFlagged(e.target.checked)} className="accent-brand" /> Bermasalah
            </label>
          </>
        )}
        <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-muted">
          <input type="checkbox" checked={unscored} onChange={(e) => { setUnscored(e.target.checked); select(""); }} className="accent-brand" /> Belum dinilai
        </label>
        <AgentFilter />
        <TimeRangeFilter />
      </div>

      <div className="grid min-h-0 gap-4 lg:grid-cols-[320px_1fr]">
        {/* Daftar */}
        <section className={`min-h-0 ${selectedId ? "hidden lg:block" : ""}`}>
          <div className="card max-h-[72vh] overflow-y-auto">
            {loadingList && items.length === 0 ? (
              <EmptyState label="Memuat…" />
            ) : items.length === 0 ? (
              <EmptyState label={unscored ? "Semua percakapan sudah dinilai." : "Belum ada transkrip dinilai."} />
            ) : (
              <>
                {items.map((it) => {
                  const active = it.conversationId === selectedId;
                  return (
                    <button key={it.conversationId} onClick={() => select(it.conversationId)}
                      className={`flex w-full flex-col gap-1 border-b border-line px-3 py-2.5 text-left transition last:border-0 ${active ? "bg-surface-2" : "hover:bg-surface-2/60"}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-medium text-ink">{it.name ?? `+${jidUser(it.remoteJid)}`}</span>
                        {it.scored ? (
                          <span className={`shrink-0 text-sm font-semibold tabular-nums ${TONE_TEXT[scoreTone(it.composite ?? 0)]}`}>{it.composite}</span>
                        ) : (
                          <span className="shrink-0 text-[10px] text-faint">belum</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-faint">
                        <span className="truncate">{it.botName}</span>
                        {it.scored && it.outcome && <span className="rounded-full bg-surface-2 px-1.5 py-0.5">{OUTCOME_LABEL[it.outcome] ?? it.outcome}</span>}
                        {it.status === "FAILED" && <span className="rounded-full bg-danger-soft px-1.5 py-0.5 text-danger">gagal</span>}
                        {it.corrected && <span className="text-brand">dikoreksi</span>}
                      </div>
                      {it.flags?.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {it.flags.map((f) => <span key={f} className="rounded-full bg-warn-soft px-1.5 py-0.5 text-[10px] text-warn">{f}</span>)}
                        </div>
                      )}
                    </button>
                  );
                })}
                {hasMore && (
                  <button onClick={() => fetchList(offset + 30, true)} className="w-full py-2.5 text-center text-xs text-muted transition hover:bg-surface-2 hover:text-ink">Muat lebih</button>
                )}
              </>
            )}
          </div>
        </section>

        {/* Detail */}
        <section className={`min-h-0 ${selectedId ? "" : "hidden lg:block"}`}>
          {!selectedId ? (
            <div className="card flex min-h-[200px] items-center justify-center text-sm text-faint">Pilih percakapan dari daftar.</div>
          ) : loadingDetail || !detail ? (
            <EmptyState label="Memuat…" />
          ) : (
            <div className="space-y-4">
              <button onClick={() => select("")} className="text-xs text-muted hover:text-ink lg:hidden">← Daftar</button>

              {/* Panel skor */}
              <div className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold text-ink">{detail.conversation.name ?? `+${jidUser(detail.conversation.remoteJid)}`}</h3>
                    <p className="text-xs text-muted">
                      {s ? `${OUTCOME_LABEL[dOutcome] ?? dOutcome} · ${new Date(detail.score!.scoredAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}` : "Belum dinilai"}
                      {detStatus === "FAILED" && <span className="text-danger"> · gagal</span>}
                    </p>
                  </div>
                  {s && <span className={`text-2xl font-bold tabular-nums ${TONE_TEXT[scoreTone(composite)]}`}>{composite}/5</span>}
                </div>

                {!s ? (
                  <div className="mt-3 text-sm text-muted">
                    Percakapan ini belum dinilai AI.
                    {detail.score?.error && <span className="block text-xs text-danger">Error terakhir: {detail.score.error}</span>}
                  </div>
                ) : (
                  <>
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {KPI.map((c) => {
                        const v = Number(s[c.key]) || 0;
                        const r = reasons[c.key];
                        return (
                          <div key={c.key} className="rounded-lg border border-line bg-surface-2/60 p-2"
                            onMouseEnter={() => setHi(r?.cites ?? [])} onMouseLeave={() => setHi([])}>
                            <div className="flex items-center justify-between">
                              <p className="text-[11px] text-muted">{c.label}</p>
                              <p className={`text-base font-semibold tabular-nums ${TONE_TEXT[scoreTone(v)]}`}>{v}</p>
                            </div>
                            {r?.why && <p className="mt-0.5 line-clamp-3 text-[11px] text-faint">{r.why}</p>}
                            {r?.cites?.length ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {r.cites.map((n) => <span key={n} className="rounded bg-surface px-1 text-[10px] text-muted ring-1 ring-line">#{n}</span>)}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                      {responseTime != null && (
                        <div className="rounded-lg border border-line bg-surface-2/60 p-2">
                          <p className="text-[11px] text-muted">Waktu Respons</p>
                          <p className={`text-base font-semibold tabular-nums ${TONE_TEXT[scoreTone(responseTime)]}`}>{responseTime}</p>
                        </div>
                      )}
                    </div>

                    {summary && <p className="mt-3 rounded-lg bg-surface-2/60 p-2.5 text-xs text-muted">{summary}</p>}
                    {failure && (
                      <div className="mt-2">
                        <span className="rounded-full bg-warn-soft px-2 py-0.5 text-[11px] text-warn">Kendala: {FAILURE_LABEL[failure] ?? failure}</span>
                      </div>
                    )}
                  </>
                )}

                <div className="mt-3 flex gap-2">
                  <button onClick={() => score(selectedId)} disabled={scoring} className="btn-ghost px-3 py-1.5 text-xs">
                    {scoring ? "Menilai…" : s ? "Skor ulang" : "Nilai dengan AI"}
                  </button>
                  {isAdmin && s && (
                    <button onClick={() => setCorrecting(true)} className="btn-ghost px-3 py-1.5 text-xs">Koreksi</button>
                  )}
                </div>
              </div>

              {/* Transkrip bernomor */}
              <div className="card max-h-[60vh] space-y-2 overflow-y-auto p-3">
                {detail.turns.length === 0 ? (
                  <EmptyState label="Tidak ada pesan." />
                ) : (
                  detail.turns.map((t) => {
                    const out = t.who === "Bot";
                    const lit = hi.includes(t.idx);
                    return (
                      <div key={t.idx} className={`flex ${out ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[80%] rounded-xl px-3 py-2 text-[13px] transition ${out ? "bg-brand/15" : "bg-surface-2"} ${lit ? "ring-2 ring-warn" : ""}`}>
                          <div className="mb-0.5 text-[10px] text-faint">#{t.idx} · {t.who === "Bot" ? "Bot" : "Pelanggan"}</div>
                          <p className="whitespace-pre-wrap break-words text-ink">{t.text}</p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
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
    </div>
  );
}
