"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Stat, EmptyState, Sparkline, RtBars, fmtMs, scoreTone } from "@/components/charts";
import { TimeRangeFilter, rangeQuery } from "@/components/perf/filters";
import ScoreCorrectDialog from "@/components/perf/score-correct-dialog";

interface RtDist {
  bins: { label: string; count: number; pastSla: boolean }[];
  medianMs: number;
  p90Ms: number;
  slowestMs: number;
  pastSlaCount: number;
  total: number;
}
interface AgentData {
  bot: { id: string; name: string; role: string };
  kpi: Record<string, number>;
  kpiTrend: Record<string, number[]>;
  responseTime: { count: number; avgMs: number; breaches: number };
  rtDistribution: RtDist;
  recent: {
    id: string;
    conversationId: string;
    reasoning: string | null;
    scoredAt: string;
    scores: Record<string, number>;
  }[];
}

const TONE_TEXT = { good: "text-brand", default: "text-ink", warn: "text-warn", bad: "text-danger" } as const;
const ROLE_LABEL: Record<string, string> = {
  SALES: "Sales", SUPPORT: "Support", ADMIN: "Admin", SALES_INTERNAL: "Sales Internal",
};
const KPI_CARDS = [
  { key: "composite", label: "Nilai keseluruhan" },
  { key: "helpfulness", label: "Membantu" },
  { key: "clarity", label: "Kejelasan" },
  { key: "politeness", label: "Kesopanan" },
  { key: "resolution", label: "Tuntas" },
] as const;

export default function AgentClient({ botId }: { botId: string }) {
  const params = useSearchParams();
  const q = rangeQuery(params, 30);
  const [data, setData] = useState<AgentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [correcting, setCorrecting] = useState<AgentData["recent"][number] | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    return fetch(`/api/scoring/agents/${botId}?${q}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, [botId, q]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setIsAdmin(d?.user?.role === "ADMIN"))
      .catch(() => undefined);
  }, []);

  if (loading) return <EmptyState label="Memuat…" />;
  if (!data) return <EmptyState label="Bot tidak ditemukan." />;

  const rt = data.rtDistribution;
  const pastSlaPct = rt.total ? Math.round((rt.pastSlaCount / rt.total) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/dashboard/performance/leaderboard?${params.toString()}`}
          className="text-sm text-muted transition hover:text-ink"
        >
          ← Peringkat
        </Link>
        <TimeRangeFilter />
      </div>

      <div>
        <h2 className="text-lg font-semibold text-ink">{data.bot.name}</h2>
        <p className="text-xs text-muted">
          {ROLE_LABEL[data.bot.role] ?? data.bot.role} · {data.responseTime.count} percakapan dinilai
        </p>
      </div>

      {/* Sorotan */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Nilai" value={`${data.kpi.composite ?? 0}/5`} tone={scoreTone(data.kpi.composite ?? 0)} />
        <Stat label="Median Balas" value={fmtMs(rt.medianMs)} sub="jam kerja" />
        <Stat label="Telat Balas" value={`${rt.pastSlaCount}`} tone={rt.pastSlaCount > 0 ? "bad" : "good"} sub={`${pastSlaPct}% dari ${rt.total}`} />
      </div>

      {/* KPI + tren */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {KPI_CARDS.map((c) => {
          const val = data.kpi[c.key] ?? 0;
          const trend = data.kpiTrend?.[c.key] ?? [];
          return (
            <div key={c.key} className="card p-4">
              <p className="text-xs text-muted">{c.label}</p>
              <p className={`mt-1 text-2xl font-semibold tabular-nums ${TONE_TEXT[scoreTone(val)]}`}>{val}</p>
              <div className="mt-2 h-7">
                <Sparkline values={trend.filter((v) => v > 0).length >= 2 ? trend : []} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Distribusi waktu balas */}
      <section className="space-y-2">
        <h3 className="section-title">Distribusi Waktu Balas</h3>
        <div className="card space-y-3 p-4">
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted">
            <span>Median <span className="font-medium text-ink">{fmtMs(rt.medianMs)}</span></span>
            <span>90% di bawah <span className="font-medium text-ink">{fmtMs(rt.p90Ms)}</span></span>
            <span>Terlama <span className="font-medium text-ink">{fmtMs(rt.slowestMs)}</span></span>
            <span>Telat <span className={`font-medium ${pastSlaPct > 0 ? "text-danger" : "text-brand"}`}>{pastSlaPct}%</span></span>
          </div>
          {rt.total === 0 ? (
            <EmptyState label="Belum ada data waktu balas." />
          ) : (
            <RtBars bins={rt.bins} />
          )}
          <div className="flex gap-4 text-[11px] text-faint">
            <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-sm bg-brand/70" /> Tepat waktu</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-sm bg-danger/70" /> Telat</span>
          </div>
        </div>
      </section>

      {/* Percakapan dinilai terbaru */}
      <section className="space-y-2">
        <h3 className="section-title">Percakapan Dinilai Terbaru</h3>
        <div className="card overflow-hidden">
          {data.recent.length === 0 ? (
            <EmptyState label="Belum ada percakapan dinilai." />
          ) : (
            data.recent.map((t) => (
              <div
                key={t.id}
                className="group relative flex items-start gap-3 border-b border-line px-4 py-3 transition last:border-0 hover:bg-surface-2"
              >
                <Link
                  href={`/dashboard/chat?c=${encodeURIComponent(t.conversationId)}`}
                  aria-label="Buka percakapan"
                  className="absolute inset-0 z-[1]"
                />
                <span className={`shrink-0 font-semibold tabular-nums ${TONE_TEXT[scoreTone(t.scores.composite ?? 0)]}`}>
                  {t.scores.composite ?? 0}/5
                </span>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-xs text-muted">{t.reasoning ?? "—"}</p>
                  <p className="mt-0.5 text-[11px] text-faint">
                    {new Date(t.scoredAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                    {t.scores.correctedBy ? " · dikoreksi" : ""}
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setCorrecting(t)}
                    className="relative z-[2] shrink-0 rounded-md px-2 py-1 text-[11px] text-muted opacity-0 transition hover:bg-surface-3 hover:text-ink group-hover:opacity-100"
                  >
                    Koreksi
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {correcting && (
        <ScoreCorrectDialog
          conversationId={correcting.conversationId}
          initial={{
            helpfulness: correcting.scores.helpfulness,
            clarity: correcting.scores.clarity,
            politeness: correcting.scores.politeness,
            resolution: correcting.scores.resolution,
          }}
          onClose={() => setCorrecting(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}
