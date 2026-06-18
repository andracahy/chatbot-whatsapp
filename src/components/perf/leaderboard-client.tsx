"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { TimeRangeFilter, rangeQuery, rangeLabel } from "@/components/perf/filters";
import { Stat, EmptyState, Sparkline, fmtMs, scoreTone } from "@/components/charts";

interface Row {
  botId: string;
  botName: string;
  role: string | null;
  avgComposite: number;
  count: number;
  countMax: number;
  medianResponseMs: number;
  trend: number[];
  needsAttention: boolean;
}
interface Kpis {
  teamComposite: number;
  conversationsScored: number;
  medianResponseMs: number;
  botsNeedingAttention: number;
}

const TONE_TEXT = { good: "text-brand", default: "text-ink", warn: "text-warn", bad: "text-danger" } as const;
const ROLE_LABEL: Record<string, string> = {
  SALES: "Sales", SUPPORT: "Support", ADMIN: "Admin", SALES_INTERNAL: "Sales Internal",
};

export default function LeaderboardClient() {
  const params = useSearchParams();
  const router = useRouter();
  const q = rangeQuery(params, 30);
  const [rows, setRows] = useState<Row[]>([]);
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [loading, setLoading] = useState(true);
  const [evalInfo, setEvalInfo] = useState<{ sampleSize: number; compositeMae: number } | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/scoring/leaderboard?${q}`)
      .then((r) => r.json())
      .then((d) => {
        setRows(d.leaderboard ?? []);
        setKpis(d.kpis ?? null);
      })
      .finally(() => setLoading(false));
  }, [q]);

  // Akurasi AI vs koreksi manusia (admin; diam bila bukan admin / belum ada koreksi).
  useEffect(() => {
    fetch("/api/scoring/eval")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (d?.sampleSize > 0 ? setEvalInfo(d) : null))
      .catch(() => undefined);
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-title">Peringkat Agen</h2>
          <p className="text-xs text-muted">Nilai kualitas balasan AI, {rangeLabel(params, 30)}</p>
          {evalInfo && (
            <p className="mt-0.5 text-[11px] text-faint">
              Akurasi AI vs koreksi: rata-rata meleset {evalInfo.compositeMae}/5 · {evalInfo.sampleSize} koreksi
            </p>
          )}
        </div>
        <TimeRangeFilter />
      </div>

      {/* KPI tim */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Nilai Tim" value={kpis ? `${kpis.teamComposite}/5` : "—"} tone={kpis ? scoreTone(kpis.teamComposite) : "default"} sub="rata-rata semua agen" />
        <Stat label="Chat Dinilai" value={kpis ? kpis.conversationsScored.toLocaleString("id-ID") : "—"} sub="total percakapan" />
        <Stat label="Median Balas" value={kpis ? fmtMs(kpis.medianResponseMs) : "—"} sub="waktu balas tipikal" />
        <Stat label="Perlu Perhatian" value={kpis ? String(kpis.botsNeedingAttention) : "—"} tone={kpis && kpis.botsNeedingAttention > 0 ? "warn" : "good"} sub="agen nilai rendah" />
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <EmptyState label="Memuat…" />
        ) : rows.length === 0 ? (
          <EmptyState label="Belum ada penilaian. Skor terisi otomatis seiring percakapan berjalan." />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-left text-xs text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">#</th>
                <th className="px-4 py-2.5 font-medium">Agen</th>
                <th className="px-4 py-2.5 font-medium">Chat</th>
                <th className="px-4 py-2.5 font-medium">Nilai</th>
                <th className="px-4 py-2.5 font-medium">Median Balas</th>
                <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Tren</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr
                  key={r.botId}
                  onClick={() => router.push(`/dashboard/performance/agents/${r.botId}?${params.toString()}`)}
                  className="cursor-pointer border-t border-line transition hover:bg-surface-2"
                >
                  <td className="px-4 py-3 text-muted tabular-nums">{i + 1}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-ink">{r.botName}</span>
                      {r.needsAttention && (
                        <span className="rounded-full bg-warn-soft px-1.5 py-0.5 text-[10px] font-medium text-warn">
                          perlu perhatian
                        </span>
                      )}
                    </div>
                    {r.role && <span className="text-[11px] text-faint">{ROLE_LABEL[r.role] ?? r.role}</span>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full bg-brand/70" style={{ width: `${(r.count / Math.max(1, r.countMax)) * 100}%` }} />
                      </div>
                      <span className="text-xs text-muted tabular-nums">{r.count}</span>
                    </div>
                  </td>
                  <td className={`px-4 py-3 font-semibold tabular-nums ${TONE_TEXT[scoreTone(r.avgComposite)]}`}>
                    {r.avgComposite}/5
                  </td>
                  <td className="px-4 py-3 text-muted tabular-nums">{fmtMs(r.medianResponseMs)}</td>
                  <td className="hidden px-4 py-3 sm:table-cell">
                    <div className="w-24">
                      <Sparkline values={r.trend.filter((v) => v > 0).length >= 2 ? r.trend : []} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
