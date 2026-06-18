"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Stat, StackedBar, EmptyState, fmtMs } from "@/components/charts";
import { TimeRangeFilter, AgentFilter, rangeQuery, rangeLabel } from "@/components/perf/filters";

interface Row {
  date?: string;
  botId?: string;
  botName?: string;
  count: number;
  fast: number;
  warning: number;
  breach: number;
  avgMs: number;
}
interface Report {
  summary: { total: number; fast: number; warning: number; breach: number; compliancePct: number };
  daily: Row[];
  byBot: Row[];
  slowest: { botId: string; botName: string; ms: number; at: string }[];
}

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

export default function ReplyReportClient() {
  const params = useSearchParams();
  const botId = params.get("botId") || "";
  const q = `${rangeQuery(params, 30)}&businessHours=1${botId ? `&botId=${botId}` : ""}`;
  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/sla/reply-report?${q}`)
      .then((r) => r.json())
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, [q]);

  const s = data?.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-title">Laporan Balasan</h2>
          <p className="text-xs text-muted">Kecepatan balasan tim, {rangeLabel(params, 30)}</p>
        </div>
        <div className="flex items-center gap-2">
          <AgentFilter />
          <TimeRangeFilter />
        </div>
      </div>

      {loading ? (
        <EmptyState label="Memuat…" />
      ) : !s ? (
        <EmptyState label="Belum ada data." />
      ) : (
        <>
          {/* KPI */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="Kepatuhan"
              value={`${s.compliancePct}%`}
              tone={s.compliancePct >= 90 ? "good" : s.compliancePct >= 70 ? "warn" : "bad"}
              sub={`${s.total} balasan`}
            />
            <Stat label="Cepat" value={String(s.fast)} tone="good" sub={`${pct(s.fast, s.total)}% balasan`} />
            <Stat label="Mulai Lambat" value={String(s.warning)} tone="warn" sub={`${pct(s.warning, s.total)}% balasan`} />
            <Stat label="Terlambat" value={String(s.breach)} tone="bad" sub={`${pct(s.breach, s.total)}% balasan`} />
          </div>

          {/* Legenda */}
          <div className="flex flex-wrap gap-4 text-[11px] text-muted">
            <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-sm bg-brand" /> Cepat</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-sm bg-warn" /> Mulai lambat</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-sm bg-danger" /> Terlambat</span>
          </div>

          {/* Tren harian */}
          <section className="space-y-2">
            <h3 className="section-title">Tren Harian</h3>
            <div className="card space-y-2.5 p-4">
              {data!.daily.length === 0 ? (
                <EmptyState label="Belum ada data." />
              ) : (
                [...data!.daily].reverse().map((d) => {
                  const comp = d.count ? Math.round(((d.count - d.breach) / d.count) * 100) : 100;
                  const compTone = comp >= 90 ? "text-brand" : comp >= 70 ? "text-warn" : "text-danger";
                  return (
                    <div key={d.date} className="flex items-center gap-3 text-xs">
                      <span className="w-16 shrink-0 text-muted tabular-nums">{d.date!.slice(5)}</span>
                      <div className="flex-1">
                        <StackedBar
                          segments={[
                            { value: d.fast, className: "bg-brand" },
                            { value: d.warning, className: "bg-warn" },
                            { value: d.breach, className: "bg-danger" },
                          ]}
                        />
                      </div>
                      <span className={`w-12 shrink-0 text-right font-medium tabular-nums ${compTone}`}>{comp}%</span>
                      <span className="hidden w-24 shrink-0 text-right text-muted tabular-nums sm:inline">
                        {d.count} · {fmtMs(d.avgMs)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Per bot */}
          <section className="space-y-2">
            <h3 className="section-title">Per Bot</h3>
            <div className="card overflow-hidden">
              {data!.byBot.length === 0 ? (
                <EmptyState label="Belum ada data." />
              ) : (
                <table className="w-full text-sm">
                  <thead className="bg-surface-2 text-left text-xs text-muted">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Bot</th>
                      <th className="px-4 py-2.5 font-medium">Total</th>
                      <th className="px-4 py-2.5 font-medium">Cepat</th>
                      <th className="px-4 py-2.5 font-medium">Mulai Lambat</th>
                      <th className="px-4 py-2.5 font-medium">Terlambat</th>
                      <th className="px-4 py-2.5 font-medium">Rata-rata</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data!.byBot.map((b) => (
                      <tr key={b.botId} className="border-t border-line">
                        <td className="px-4 py-2.5 font-medium text-ink">{b.botName}</td>
                        <td className="px-4 py-2.5 text-ink tabular-nums">{b.count}</td>
                        <td className="px-4 py-2.5 text-brand tabular-nums">{b.fast}</td>
                        <td className={`px-4 py-2.5 tabular-nums ${b.warning > 0 ? "text-warn" : "text-muted"}`}>{b.warning}</td>
                        <td className={`px-4 py-2.5 tabular-nums ${b.breach > 0 ? "text-danger" : "text-muted"}`}>{b.breach}</td>
                        <td className="px-4 py-2.5 text-muted tabular-nums">{fmtMs(b.avgMs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          {/* Balasan terlama */}
          {data!.slowest.length > 0 && (
            <section className="space-y-2">
              <h3 className="section-title">Balasan Terlama</h3>
              <div className="card overflow-hidden">
                {data!.slowest.map((sl, i) => (
                  <div
                    key={`${sl.botId}-${sl.at}-${i}`}
                    className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5 last:border-0"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-5 shrink-0 text-center text-xs text-faint tabular-nums">{i + 1}</span>
                      <div className="min-w-0">
                        <p className="truncate text-sm text-ink">{sl.botName}</p>
                        <p className="text-[11px] text-faint">
                          {new Date(sl.at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger tabular-nums">
                      {fmtMs(sl.ms)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
