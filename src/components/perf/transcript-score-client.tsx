"use client";

import { useCallback, useEffect, useRef, useState, type UIEvent } from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { EmptyState, scoreTone } from "@/components/charts";
import { TimeRangeFilter, AgentFilter, rangeQuery } from "@/components/perf/filters";
import { Select } from "@/components/ui/select";
import ScoreCorrectDialog from "@/components/perf/score-correct-dialog";
import ScoringPromptDialog from "@/components/perf/scoring-prompt-dialog";

// Spinner kecil untuk tombol aksi (loading inline).
function Spinner() {
  return (
    <svg className="h-3.5 w-3.5 animate-spin" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M14.5 8a6.5 6.5 0 0 0-6.5-6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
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
  error?: string | null;
  stale?: boolean;
  scoredAt: string | null;
  corrected?: boolean;
  scored: boolean;
  flags: string[];
}
interface Turn { idx: number; who: "User" | "Bot" | "Agen"; text: string; timestamp: string }
interface BulkProgress {
  running: boolean;
  total: number;
  ok: number;
  failed: number;
  skipped: number;
  processed: number;
  remaining: number;
}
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
// Penjelasan ramah untuk error mentah dari scorer (kenapa gagal/dilewati).
function explainScoreError(status: string, error?: string | null): string | null {
  if (status === "SKIPPED") return "Percakapan terlalu pendek untuk dinilai.";
  if (status === "FAILED") {
    if (!error) return "Penilaian gagal (sebab tak tercatat). Coba nilai ulang.";
    if (/tak mengembalikan|no result|empty/i.test(error)) return "AI tidak membalas (kosong/timeout). Cek koneksi AI lalu coba lagi.";
    return error;
  }
  return null;
}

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
  const [unscoredCount, setUnscoredCount] = useState(0);
  const [staleCount, setStaleCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [detail, setDetail] = useState<Detail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [scoringIds, setScoringIds] = useState<Set<string>>(new Set()); // id² percakapan yg sedang di-skor (boleh >1 bersamaan)
  const [scoringAll, setScoringAll] = useState(false);
  const [progress, setProgress] = useState<BulkProgress | null>(null);
  const [promptOpen, setPromptOpen] = useState(false);
  const [hi, setHi] = useState<number[]>([]); // turn idx ter-highlight
  const [mobileView, setMobileView] = useState<"chat" | "score">("chat"); // toggle pane di mobile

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
          setUnscoredCount(d.unscoredCount ?? 0);
          setStaleCount(d.staleCount ?? 0);
          setHasMore(Boolean(d.hasMore));
          setOffset(off);
        })
        .finally(() => setLoadingList(false));
    },
    [range, botId, outcome, status, flagged, unscored, q],
  );

  // Infinite scroll: muat halaman berikutnya saat mendekati dasar daftar. Guard
  // ganda (loadingList/loadingMore/hasMore) cegah fetch dobel saat scroll cepat.
  const loadMore = useCallback(() => {
    if (loadingList || loadingMore || !hasMore) return;
    setLoadingMore(true);
    fetchList(offset + 30, true).finally(() => setLoadingMore(false));
  }, [loadingList, loadingMore, hasMore, offset, fetchList]);

  const onListScroll = useCallback(
    (e: UIEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 160) loadMore();
    },
    [loadMore],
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

  // Lacak percakapan yang sedang dibuka (live) agar callback async tak ketimpa
  // saat user pindah percakapan di tengah proses skor.
  const selectedRef = useRef(selectedId);
  useEffect(() => { selectedRef.current = selectedId; }, [selectedId]);

  async function score(id: string) {
    if (scoringIds.has(id)) return; // cegah double-trigger percakapan yang sama
    setScoringIds((s) => new Set(s).add(id));
    await fetch("/api/scoring", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: id }),
    }).catch(() => undefined);
    // Hanya muat ulang detail bila percakapan ini MASIH dibuka (cegah data A
    // menimpa tampilan B saat user sudah pindah).
    if (selectedRef.current === id) await loadDetail();
    fetchList(offset, false);
    setScoringIds((s) => { const n = new Set(s); n.delete(id); return n; });
  }

  // Batch: nilai semua percakapan yang belum dinilai (async di server → balas cepat).
  // Server melaporkan progress nyata via /api/scoring/progress; kita poll sampai
  // run benar-benar selesai (bukan timer buta), sambil refresh daftar agar skor
  // yang masuk bertahap ikut tampil.
  async function scoreAll() {
    setScoringAll(true);
    // Tampilkan panel seketika (running=true) agar tak menunggu poll pertama.
    setProgress({ running: true, total: 0, ok: 0, failed: 0, skipped: 0, processed: 0, remaining: 0 });
    const days = Math.min(30, Number(params.get("days")) || 30);
    await fetch(`/api/scoring/backfill?days=${days}&limit=200&async=1`, { method: "POST" }).catch(() => undefined);

    let sawRunning = false;
    // Cap ~5 menit (200 × 1.5s) sebagai pengaman bila run menggantung.
    for (let i = 0; i < 200; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const p: BulkProgress | null = await fetch("/api/scoring/progress")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      if (p) setProgress(p);
      await fetchList(0, false);
      if (p?.running) sawRunning = true;
      // Selesai bila run sempat aktif lalu berhenti; atau tak pernah aktif (mis.
      // tak ada yg perlu dinilai / dilewati guard scheduler) setelah ~10 detik.
      if (sawRunning && p && !p.running) break;
      if (!sawRunning && i > 6) break;
    }
    setScoringAll(false);
    // Panel hasil DIBIARKAN tampil (tidak auto-hilang) agar bisa di-review —
    // user menutup manual lewat tombol ×, atau klik angka untuk drill-in.
  }

  // Drill-in dari panel hasil: filter daftar ke status tertentu (Berhasil/Gagal)
  // supaya mudah me-review yang mana & kenapa. (SKIPPED tak masuk daftar.)
  function reviewStatus(s: "SCORED" | "FAILED") {
    setUnscored(false);
    setFlagged(false);
    setOutcome("");
    setStatus(s);
    select("");
  }

  // Hapus skor (admin): percakapan kembali "belum dinilai" & bisa di-skor ulang.
  async function deleteScore(id: string) {
    if (!confirm("Hapus skor percakapan ini? Bisa dinilai ulang nanti.")) return;
    await fetch(`/api/scoring/transcripts/${id}`, { method: "DELETE" }).catch(() => undefined);
    select("");
    fetchList(0, false);
  }

  // FAILED/SKIPPED menyimpan scores={} (objek kosong, tetap truthy) → anggap null
  // agar UI render empty-state beralasan, bukan kartu KPI semua 0.
  const rawScores = detail?.score?.scores ?? null;
  const s = rawScores && Object.keys(rawScores).length > 0 ? rawScores : null;
  const composite = s ? Number(s.composite) || 0 : 0;
  // outcome hanya ada untuk role sales (corong order). Non-sales: sembunyikan badge.
  const hasOutcome = !!(s && typeof s.outcome === "string");
  const dOutcome = hasOutcome ? (s!.outcome as string) : "unknown";
  const reasons = (s?.reasons ?? {}) as Record<string, { why?: string; cites?: number[] }>;
  const failure = s && typeof s.failureReason === "string" ? s.failureReason : null;
  const responseTime = s && s.responseTime != null ? Number(s.responseTime) : null;
  const summary = s && typeof s.summary === "string" ? s.summary : detail?.score?.reasoning ?? null;
  const detStatus = detail?.score?.status ?? null;
  // Skor basi: ada chat baru setelah dinilai (bukan koreksi manusia yang dilindungi).
  const detailStale = !!(
    detStatus === "SCORED" && !s?.correctedBy &&
    detail?.conversation.lastMessageAt && detail?.score?.scoredAt &&
    new Date(detail.conversation.lastMessageAt) > new Date(detail.score.scoredAt)
  );

  // Loading skor HANYA untuk percakapan yang sedang dibuka (per-percakapan, bukan global).
  const scoringThis = scoringIds.has(selectedId);

  // Tinggi tetap frame 3-pane (full-height) — sisakan ruang heading layout + tabs + toolbar.
  const FRAME_H = "h-[calc(100vh-15rem)] min-h-[480px]";

  const QUICK_CHIPS = [
    { label: "Semua",       active: !flagged && !unscored, action: () => { setFlagged(false); setUnscored(false); select(""); } },
    { label: "Bermasalah",  active: flagged && !unscored,  action: () => { setFlagged(true);  setUnscored(false); } },
    { label: "Belum dinilai", active: unscored,            action: () => { setUnscored(true); setFlagged(false);  select(""); } },
  ];

  // ── Pane KIRI: filter (fixed) + daftar (scroll) ──
  const listPane = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-col gap-1.5 border-b border-line p-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama / nomor…" className="input w-full text-xs" />
        {!unscored && (
          <>
            <Select value={outcome} onChange={setOutcome} options={OUTCOME_OPTS} />
            <Select value={status} onChange={setStatus} options={STATUS_OPTS} />
          </>
        )}
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {QUICK_CHIPS.map((c) => (
            <button key={c.label} onClick={c.action}
              className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${c.active ? "bg-brand text-bg" : "bg-surface-2 text-muted hover:text-ink"}`}>
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto" onScroll={onListScroll}>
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
                <button key={it.conversationId} onClick={() => { select(it.conversationId); setMobileView("chat"); }}
                  className={`flex w-full flex-col gap-1.5 border-b border-line px-3 py-3 text-left transition last:border-0 ${active ? "border-l-2 border-l-brand bg-surface-2" : "hover:bg-surface-2/50"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="truncate text-[13px] font-semibold leading-snug text-ink">{it.name ?? `+${jidUser(it.remoteJid)}`}</span>
                    {scoringIds.has(it.conversationId) ? (
                      <span className="shrink-0 text-brand" title="Sedang dinilai…"><Spinner /></span>
                    ) : it.status === "SCORED" ? (
                      <span className={`shrink-0 text-sm font-bold tabular-nums ${TONE_TEXT[tone]}`}>{it.composite}</span>
                    ) : it.status === "FAILED" ? (
                      <span className="shrink-0 text-[10px] font-semibold uppercase text-danger">gagal</span>
                    ) : (
                      <span className="shrink-0 text-[10px] text-faint">belum</span>
                    )}
                  </div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-faint">
                    {it.botName}{it.scored && it.outcome ? ` · ${OUTCOME_LABEL[it.outcome] ?? it.outcome}` : ""}
                  </p>
                  {/* FAILED/SKIPPED → tampilkan ALASAN; selain itu → ringkasan. */}
                  {it.status === "FAILED" || it.status === "SKIPPED" ? (
                    <p className={`line-clamp-2 text-[11px] leading-relaxed ${it.status === "FAILED" ? "text-danger" : "text-muted"}`}>
                      {explainScoreError(it.status, it.error)}
                    </p>
                  ) : (
                    it.summary && <p className="line-clamp-2 text-[11px] leading-relaxed text-faint">{it.summary}</p>
                  )}
                  {(it.flags?.length > 0 || it.status === "FAILED" || it.status === "SKIPPED" || it.corrected || it.stale) && (
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {it.status === "FAILED" && <span className="rounded-sm bg-danger-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-danger">Gagal</span>}
                      {it.status === "SKIPPED" && <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">Dilewati</span>}
                      {it.stale && <span className="rounded-sm bg-brand/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand" title="Ada chat baru setelah dinilai — skor mungkin basi">Chat baru</span>}
                      {it.flags.map((f) => <span key={f} className="rounded-sm bg-warn-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warn">{f}</span>)}
                      {it.corrected && <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand">Koreksi</span>}
                    </div>
                  )}
                </button>
              );
            })}
            {/* Infinite scroll: indikator di dasar daftar. Loading saat memuat,
                hint saat masih ada data, "akhir" saat habis. */}
            {loadingMore ? (
              <div className="flex items-center justify-center gap-2 py-3 text-xs text-muted">
                <svg className="h-3.5 w-3.5 animate-spin" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
                  <path d="M14.5 8a6.5 6.5 0 0 0-6.5-6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                Memuat lagi…
              </div>
            ) : hasMore ? (
              <button onClick={loadMore} className="w-full py-3 text-center text-[11px] text-faint transition hover:bg-surface-2 hover:text-muted">
                Scroll untuk memuat lagi
              </button>
            ) : (
              items.length > 0 && <div className="py-3 text-center text-[11px] text-faint">— akhir daftar —</div>
            )}
          </>
        )}
      </div>
    </div>
  );

  // ── Pane TENGAH: header percakapan (fixed) + bubble (scroll) ──
  const chatPane =
    !selectedId ? (
      <div className="flex h-full items-center justify-center text-sm text-faint">Pilih percakapan dari daftar.</div>
    ) : loadingDetail || !detail ? (
      <div className="flex h-full items-center justify-center"><EmptyState label="Memuat…" /></div>
    ) : (
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-semibold text-ink">
              {detail.conversation.name ?? `+${jidUser(detail.conversation.remoteJid)}`}
            </h3>
            <p className="mt-0.5 truncate text-[11px] text-faint">
              {detail.turns.length} pesan
              {hasOutcome ? ` · ${OUTCOME_LABEL[dOutcome] ?? dOutcome}` : ""}
            </p>
          </div>
          {/* Buka percakapan ini di halaman chat (tab baru → review transkrip tak hilang). */}
          <Link
            href={`/dashboard/chat?c=${selectedId}`}
            target="_blank"
            rel="noopener noreferrer"
            title="Buka percakapan di halaman chat"
            className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M6 3H3.5v9.5H13V10" />
              <path d="M9 3h4v4M13 3l-6 6" />
            </svg>
            Buka chat
          </Link>
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {detail.turns.length === 0 ? (
            <EmptyState label="Tidak ada pesan." />
          ) : (
            detail.turns.map((t) => {
              const out = t.who !== "User";
              const lit = hi.includes(t.idx);
              const label = t.who === "Agen" ? "Agen (CS)" : t.who === "Bot" ? "Bot" : "Pelanggan";
              return (
                <div key={t.idx} className={`flex ${out ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[80%] rounded-xl px-3 py-2 text-[13px] transition ${out ? (t.who === "Agen" ? "bg-warn-soft" : "bg-brand/15") : "bg-surface-2"} ${lit ? "ring-2 ring-warn" : ""}`}>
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
    );

  // ── Pane KANAN: header composite (fixed) + kartu KPI (scroll) + aksi (fixed) ──
  const scorePane =
    !selectedId ? (
      <div className="flex h-full items-center justify-center text-sm text-faint">—</div>
    ) : loadingDetail || !detail ? (
      <div className="flex h-full items-center justify-center"><EmptyState label="Memuat…" /></div>
    ) : (
      <div className="flex h-full min-h-0 flex-col">
        {/* header: Composite + outcome + meta */}
        <div className="border-b border-line px-4 py-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">Composite</h3>
            {s ? (
              <span className={`text-2xl font-bold tabular-nums leading-none ${TONE_TEXT[scoreTone(composite)]}`}>
                {composite}<span className="text-sm font-normal text-faint">/5</span>
              </span>
            ) : (
              <span className="text-[11px] text-faint">belum dinilai</span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {hasOutcome && (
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
            {detailStale && (
              <span className="inline-flex items-center gap-1 rounded border border-brand/30 bg-brand/10 px-2 py-0.5 text-[10px] font-medium text-brand" title="Ada chat baru setelah skor dibuat — klik 'Skor ulang' untuk perbarui">
                Chat baru sejak dinilai
              </span>
            )}
          </div>
        </div>

        {!s ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            {detStatus === "SKIPPED" ? (
              <>
                <span className="rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Dilewati</span>
                <p className="text-sm text-muted">{explainScoreError("SKIPPED", detail.score?.error)}</p>
                <p className="text-xs text-faint">Tambah lebih banyak pesan agar bisa dinilai.</p>
              </>
            ) : detStatus === "FAILED" ? (
              <>
                <span className="rounded-full bg-danger-soft px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-danger">Gagal</span>
                <p className="text-sm text-danger">{explainScoreError("FAILED", detail.score?.error)}</p>
                <div className="flex gap-2">
                  <button onClick={() => score(selectedId)} disabled={scoringThis} className="btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs">
                    {scoringThis ? <><Spinner /> Menilai…</> : "Coba nilai lagi"}
                  </button>
                  {isAdmin && (
                    <button onClick={() => deleteScore(selectedId)} className="btn-ghost px-3 py-1.5 text-xs text-danger hover:bg-danger/10">
                      Hapus
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-faint">Belum dinilai AI.</p>
                <button onClick={() => score(selectedId)} disabled={scoringThis} className="btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs">
                  {scoringThis ? <><Spinner /> Menilai…</> : "Nilai dengan AI"}
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            {/* kartu KPI bertumpuk vertikal */}
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
              {KPI.map((c) => {
                const v = Number(s[c.key]) || 0;
                const r = reasons[c.key];
                const tone = scoreTone(v);
                const barCls = tone === "good" ? "bg-brand" : tone === "warn" ? "bg-warn" : "bg-danger";
                return (
                  <div key={c.key}
                    className="rounded-xl border border-line bg-surface-2/40 p-3.5 transition-colors hover:border-brand/40"
                    onMouseEnter={() => setHi(r?.cites ?? [])} onMouseLeave={() => setHi([])}>
                    <div className="mb-2 flex items-baseline justify-between gap-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-ink">{c.label}</h4>
                      <span className={`text-lg font-bold tabular-nums ${TONE_TEXT[tone]}`}>{v}<span className="text-xs font-normal text-faint">/5</span></span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div className={`h-full rounded-full transition-all duration-500 ${barCls}`} style={{ width: `${(v / 5) * 100}%` }} />
                    </div>
                    {r?.why && <p className="mt-2.5 text-xs leading-relaxed text-muted">{r.why}</p>}
                    {r?.cites?.length ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {r.cites.map((n) => <span key={n} className="rounded border border-line bg-surface px-1.5 py-0.5 text-[10px] text-muted">#{n}</span>)}
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {/* Pengetahuan produk — KHUSUS sales (opsional). number = dinilai, null = N/A. */}
              {typeof s.productKnowledge === "number" && (() => {
                const v = Number(s.productKnowledge) || 0;
                const r = reasons.product_knowledge;
                const tone = scoreTone(v);
                const barCls = tone === "good" ? "bg-brand" : tone === "warn" ? "bg-warn" : "bg-danger";
                return (
                  <div className="rounded-xl border border-line bg-surface-2/40 p-3.5 transition-colors hover:border-brand/40"
                    onMouseEnter={() => setHi(r?.cites ?? [])} onMouseLeave={() => setHi([])}>
                    <div className="mb-2 flex items-baseline justify-between gap-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-ink">Pengetahuan Produk</h4>
                      <span className={`text-lg font-bold tabular-nums ${TONE_TEXT[tone]}`}>{v}<span className="text-xs font-normal text-faint">/5</span></span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div className={`h-full rounded-full transition-all duration-500 ${barCls}`} style={{ width: `${(v / 5) * 100}%` }} />
                    </div>
                    {r?.why && <p className="mt-2.5 text-xs leading-relaxed text-muted">{r.why}</p>}
                    {r?.cites?.length ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {r.cites.map((n) => <span key={n} className="rounded border border-line bg-surface px-1.5 py-0.5 text-[10px] text-muted">#{n}</span>)}
                      </div>
                    ) : null}
                  </div>
                );
              })()}
              {s.productKnowledge === null && (
                <div className="rounded-xl border border-dashed border-line bg-surface-2/20 p-3 text-[11px] text-faint">
                  <span className="font-semibold uppercase tracking-wide text-muted">Pengetahuan Produk</span>
                  {" · N/A — tak ada bahasan produk"}
                </div>
              )}

              {/* ringkasan + failure */}
              {(summary || failure) && (
                <div className="rounded-xl border border-line bg-surface-2/40 p-3.5">
                  {summary && (
                    <div className="flex gap-2">
                      <div className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand/60" />
                      <p className="text-xs leading-relaxed text-muted">{summary}</p>
                    </div>
                  )}
                  {failure && (
                    <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-warn/30 bg-warn-soft px-2 py-0.5 text-[10px] text-warn">⚠ {FAILURE_LABEL[failure] ?? failure}</span>
                  )}
                </div>
              )}
            </div>

            {/* aksi (fixed footer) */}
            <div className="flex gap-2 border-t border-line p-3">
              <button onClick={() => score(selectedId)} disabled={scoringThis} className="btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs">
                {scoringThis ? <><Spinner /> Menilai…</> : "Skor ulang"}
              </button>
              {isAdmin && <button onClick={() => setCorrecting(true)} className="btn-ghost px-3 py-1.5 text-xs">Koreksi</button>}
              {isAdmin && (
                <button onClick={() => deleteScore(selectedId)} className="btn-ghost ml-auto px-3 py-1.5 text-xs text-danger hover:bg-danger/10">
                  Hapus
                </button>
              )}
            </div>
          </>
        )}
      </div>
    );

  return (
    <div className="flex flex-col gap-3">
      {/* ── Toolbar: judul + range + agent ── */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div>
          <h2 className="section-title">Transkrip Ter-skor</h2>
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
            <span>{total} ter-skor</span>
            {unscoredCount > 0 && (
              <>
                <span className="text-faint">·</span>
                <button
                  onClick={() => { setUnscored(true); setFlagged(false); setStatus(""); select(""); }}
                  className="text-warn transition hover:underline"
                  title="Percakapan yang belum dinilai — klik untuk lihat"
                >
                  {unscoredCount} belum dinilai
                </button>
              </>
            )}
            {staleCount > 0 && (
              <>
                <span className="text-faint">·</span>
                <span className="text-brand" title="Sudah dinilai tapi ada chat baru sesudahnya — ikut dinilai ulang saat 'Nilai semua'">
                  {staleCount} perlu re-score
                </span>
              </>
            )}
          </p>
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

      {/* ── Panel progress bulk "Nilai semua" ── */}
      {progress && (() => {
        const pct = progress.total > 0 ? Math.round((progress.processed / progress.total) * 100) : 0;
        const done = !progress.running;
        return (
          <div className="rounded-xl border border-line bg-surface px-4 py-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-medium text-ink">
                {done ? (
                  <svg className="h-4 w-4 text-brand" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                    <circle cx="8" cy="8" r="6.5" /><path d="M5 8.2l2 2 4-4.4" />
                  </svg>
                ) : (
                  <svg className="h-4 w-4 animate-spin text-brand" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
                    <path d="M14.5 8a6.5 6.5 0 0 0-6.5-6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                )}
                {done ? "Hasil penilaian terakhir" : "Menilai semua transkrip…"}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs tabular-nums text-muted">
                  {progress.total > 0 ? `${progress.processed}/${progress.total} · ${pct}%` : "menyiapkan…"}
                </span>
                {done && (
                  <button
                    onClick={() => setProgress(null)}
                    className="rounded p-0.5 text-muted transition hover:bg-surface-2 hover:text-ink"
                    aria-label="Tutup ringkasan"
                    title="Tutup"
                  >
                    <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75"><path d="M4 4l8 8M12 4l-8 8" /></svg>
                  </button>
                )}
              </div>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full rounded-full bg-brand transition-all duration-500 ${progress.total === 0 && !done ? "animate-pulse" : ""}`} style={{ width: `${progress.total > 0 ? pct : 100}%` }} />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
              <button onClick={() => reviewStatus("SCORED")} title="Lihat yang berhasil"
                className="flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-brand transition hover:bg-brand/10">
                <svg className="h-3 w-3" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3.5 8.5l3 3 6-6.5" /></svg>
                Berhasil <span className="font-semibold tabular-nums">{progress.ok}</span>
              </button>
              <button onClick={() => reviewStatus("FAILED")} title="Lihat yang gagal + alasannya"
                className="flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-danger transition hover:bg-danger/10">
                <svg className="h-3 w-3" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
                Gagal <span className="font-semibold tabular-nums">{progress.failed}</span>
              </button>
              <span className="flex items-center gap-1.5 px-1.5 py-0.5 text-muted" title="Percakapan terlalu pendek untuk dinilai (tak masuk daftar)">
                <svg className="h-3 w-3" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true"><circle cx="8" cy="8" r="6.5" /><path d="M5.5 8h5" /></svg>
                Dilewati <span className="font-semibold tabular-nums">{progress.skipped}</span>
              </span>
              <span className="flex items-center gap-1.5 px-1.5 py-0.5 text-faint">
                Sisa <span className="font-semibold tabular-nums">{progress.remaining}</span>
              </span>
              {done && progress.failed > 0 && (
                <span className="ml-auto text-faint">Klik Berhasil/Gagal untuk lihat detail</span>
              )}
            </div>
          </div>
        );
      })()}

      {/* ── Desktop: 3-pane (daftar | chat | nilai) — 1 frame ber-border, tinggi penuh ── */}
      <div className={`hidden overflow-hidden rounded-xl border border-line bg-surface lg:grid lg:grid-cols-[280px_minmax(0,1fr)_360px] lg:grid-rows-1 ${FRAME_H}`}>
        <div className="h-full min-h-0 overflow-hidden border-r border-line">{listPane}</div>
        <div className="h-full min-h-0 overflow-hidden border-r border-line">{chatPane}</div>
        <div className="h-full min-h-0 overflow-hidden">{scorePane}</div>
      </div>

      {/* ── Mobile: 1 pane aktif (daftar → chat/nilai) ── */}
      <div className={`flex flex-col overflow-hidden rounded-xl border border-line bg-surface lg:hidden ${FRAME_H}`}>
        {!selectedId ? (
          <div className="min-h-0 flex-1 overflow-hidden">{listPane}</div>
        ) : (
          <>
            <div className="flex items-center gap-2 border-b border-line p-2">
              <button onClick={() => select("")} className="px-1 text-xs text-muted hover:text-ink">← Daftar</button>
              <div className="ml-auto flex gap-1">
                {(["chat", "score"] as const).map((v) => (
                  <button key={v} onClick={() => setMobileView(v)}
                    className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${mobileView === v ? "bg-brand text-bg" : "bg-surface-2 text-muted hover:text-ink"}`}>
                    {v === "chat" ? "Chat" : "Nilai"}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">{mobileView === "chat" ? chatPane : scorePane}</div>
          </>
        )}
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
          initialReasons={{
            helpfulness: reasons.helpfulness?.why ?? "",
            clarity: reasons.clarity?.why ?? "",
            politeness: reasons.politeness?.why ?? "",
            resolution: reasons.resolution?.why ?? "",
          }}
          initialSummary={summary ?? ""}
          onClose={() => setCorrecting(false)}
          onSaved={() => { loadDetail(); fetchList(offset, false); }}
        />
      )}

      {promptOpen && <ScoringPromptDialog onClose={() => setPromptOpen(false)} />}
    </div>
  );
}
