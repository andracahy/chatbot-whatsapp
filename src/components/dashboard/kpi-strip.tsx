"use client";

import { fmtMs } from "@/components/charts";
import type { SlaPendingItem } from "@/lib/types";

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

type IconProps = { className?: string };

const I = {
  clock: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
      <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
    </svg>
  ),
  gauge: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
      <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z" />
    </svg>
  ),
  pulse: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
      <path d="M3 12h4l2 6 4-14 2 8h6" />
    </svg>
  ),
  chat: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
      <path d="M21 11.5a8.38 8.38 0 0 1-9 8.4 9 9 0 0 1-4-1L3 20l1.1-4.5a8.5 8.5 0 1 1 16.9-4Z" />
    </svg>
  ),
};

function Kpi({
  icon, label, value, sub, warn, valueClass,
}: {
  icon: React.ReactNode; label: string; value: string; sub?: string; warn?: boolean; valueClass?: string;
}) {
  return (
    <div className={`card px-4 py-3 transition hover:bg-surface-2 ${warn ? "border-warn/40" : ""}`}>
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
        <span className="text-faint">{icon}</span>
        <span>{label}</span>
      </div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${valueClass ?? (warn ? "text-warn" : "text-ink")}`}>
        {value}
      </div>
      {sub && <div className="mt-1 text-xs text-faint">{sub}</div>}
    </div>
  );
}

interface KpiStripProps {
  pending: SlaPendingItem[];
  sla: SlaData | null;
  thresholds: { warningMs: number; breachMs: number };
}

export default function KpiStrip({ pending, sla, thresholds }: KpiStripProps) {
  const compliance = sla?.summary.compliance ?? 100;
  const complianceTone =
    compliance >= 90 ? "text-brand" : compliance >= 70 ? "text-warn" : "text-danger";
  const fmtMin = (ms: number) => `${Math.round(ms / 60000)}m`;

  return (
    <section className="grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
      <Kpi
        icon={<I.clock className="h-3.5 w-3.5" />}
        label="Menunggu Dibalas"
        value={String(pending.length)}
        warn={pending.length > 0}
        sub={pending.length > 0 ? "Perlu segera dibalas" : "Semua sudah dibalas"}
      />
      <Kpi
        icon={<I.gauge className="h-3.5 w-3.5" />}
        label="Tepat Waktu"
        value={`${compliance}%`}
        valueClass={complianceTone}
        sub={sla ? `${sla.summary.fast} balasan sesuai target · 7 hari` : "—"}
      />
      <Kpi
        icon={<I.chat className="h-3.5 w-3.5" />}
        label="Percakapan Hari Ini"
        value={sla ? sla.summary.todayConversations.toLocaleString("id-ID") : "—"}
        sub="aktif sejak tengah malam"
      />
      <Kpi
        icon={<I.pulse className="h-3.5 w-3.5" />}
        label="Rata-rata Balas"
        value={sla ? fmtMs(sla.summary.avgMs) : "—"}
        sub="rata-rata waktu balas"
      />
    </section>
  );
}
