"use client";

interface InsightItem {
  id: string;
  kind: string;
  severity: "INFO" | "WARN" | "CRIT";
  title: string;
  detail: string | null;
  narrative: string | null;
}

type IconProps = { className?: string };

const PulseIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
    <path d="M3 12h4l2 6 4-14 2 8h6" />
  </svg>
);

interface InsightBannerProps {
  insights: InsightItem[];
  isAdmin: boolean;
  onAck: (id: string) => void;
}

export default function InsightBanner({ insights, isAdmin, onAck }: InsightBannerProps) {
  if (insights.length === 0) return null;

  return (
    <section className="shrink-0 space-y-2">
      {insights.map((it) => (
        <div
          key={it.id}
          className={`flex items-start gap-3 rounded-xl border px-4 py-2.5 ${
            it.severity === "CRIT" ? "border-danger/30 bg-danger-soft/40" : "border-warn/30 bg-warn-soft/40"
          }`}
        >
          <span className={`mt-0.5 shrink-0 ${it.severity === "CRIT" ? "text-danger" : "text-warn"}`}>
            <PulseIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-ink">{it.title}</p>
            <p className="text-xs text-muted">{it.narrative ?? it.detail}</p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onAck(it.id)}
              className="shrink-0 rounded-lg px-2 py-1 text-[11px] text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              Tandai dibaca
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
