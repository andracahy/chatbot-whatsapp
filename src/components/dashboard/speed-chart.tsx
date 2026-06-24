"use client";

import type { SlaTier } from "@/lib/types";

interface SlaData {
  thresholds: { warningMs: number; breachMs: number };
  summary: {
    total: number;
    breaches: number;
    warnings: number;
    fast: number;
    avgMs: number;
    p50: number;
    p95: number;
    compliance: number;
    todayConversations: number;
  };
  distribution: { label: string; count: number }[];
}

// Batas bawah tiap bucket distribusi (detik) — sejajar EDGES di lib/sla/percentile.ts.
const BUCKET_LOWER_SEC = [0, 30, 60, 120, 180, 300, 600, 1200];

const BAR: Record<SlaTier, string> = { breach: "bg-danger/70", warning: "bg-warn/70", ok: "bg-brand/70" };

interface SpeedChartProps {
  sla: SlaData | null;
  thresholds: { warningMs: number; breachMs: number };
}

export default function SpeedChart({ sla, thresholds }: SpeedChartProps) {
  const fmtMin = (ms: number) => `${Math.round(ms / 60000)}m`;
  const distMax = Math.max(1, ...(sla?.distribution.map((d) => d.count) ?? [1]));
  const hasDist = (sla?.distribution.some((d) => d.count > 0)) ?? false;

  return (
    <section className="shrink-0 panel p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h2 className="text-sm font-semibold text-ink">Kecepatan Balas · 7 Hari</h2>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-brand" />
              <span className="font-medium text-ink">Cepat</span> &lt;{fmtMin(thresholds.warningMs)}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-warn" />
              <span className="font-medium text-ink">Mulai Lambat</span> {fmtMin(thresholds.warningMs)}–{fmtMin(thresholds.breachMs)}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-danger" />
              <span className="font-medium text-ink">Terlambat</span> &gt;{fmtMin(thresholds.breachMs)}
            </span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg border border-brand/30 bg-brand-soft px-3 py-1 text-center">
            <div className="text-[10px] uppercase tracking-wide text-muted">Cepat</div>
            <div className="text-base font-semibold tabular-nums text-brand">
              {sla?.summary.fast ?? 0}
            </div>
          </div>
          <div className={`rounded-lg border px-3 py-1 text-center ${sla && sla.summary.breaches > 0 ? "border-danger/30 bg-danger-soft" : "border-line bg-bg-soft"}`}>
            <div className="text-[10px] uppercase tracking-wide text-muted">Terlambat</div>
            <div className={`text-base font-semibold tabular-nums ${sla && sla.summary.breaches > 0 ? "text-danger" : "text-faint"}`}>
              {sla?.summary.breaches ?? 0}
            </div>
          </div>
        </div>
      </div>

      {hasDist ? (
        <>
          {/* Bar area — kolom h-full supaya flex/height punya ruang (kalau tidak, bar collapse). */}
          <div className="flex items-end gap-1.5" style={{ height: 160 }}>
            {(sla?.distribution ?? []).map((d, i) => {
              const lowerMs = BUCKET_LOWER_SEC[i] * 1000;
              const tier: SlaTier =
                lowerMs >= thresholds.breachMs ? "breach" : lowerMs >= thresholds.warningMs ? "warning" : "ok";
              const pct = d.count > 0 ? Math.max(8, (d.count / distMax) * 88) : 0;
              return (
                <div
                  key={d.label}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                  title={`${d.label}: ${d.count}`}
                >
                  {d.count > 0 && (
                    <span className="text-[10px] font-medium tabular-nums text-muted">{d.count}</span>
                  )}
                  <div
                    className={`w-full rounded-t ${BAR[tier]} transition-all`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>
          {/* Label sumbu-X dipisah supaya selalu lurus & tak tergencet bar. */}
          <div className="mt-1.5 flex gap-1.5">
            {(sla?.distribution ?? []).map((d) => (
              <span key={d.label} className="flex-1 truncate text-center text-[9px] text-faint">
                {d.label}
              </span>
            ))}
          </div>
        </>
      ) : (
        <div className="flex items-center justify-center text-xs text-faint" style={{ height: 160 }}>
          Belum ada data dalam 7 hari terakhir
        </div>
      )}
    </section>
  );
}
