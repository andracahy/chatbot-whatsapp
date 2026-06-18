"use client";

// Primitif chart/stat reusable (div/SVG, tanpa lib chart). Konsisten token tema.

export function fmtMs(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} dtk`;
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

export function fmtWait(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}d`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}j ${m % 60}m`;
}

export type Tone = "default" | "good" | "warn" | "bad";

const TONE_TEXT: Record<Tone, string> = {
  default: "text-ink",
  good: "text-brand",
  warn: "text-warn",
  bad: "text-danger",
};

// Warna nilai skor 0–5 (ambang sama seperti project lama).
export function scoreTone(n: number): Tone {
  if (n >= 4.3) return "good";
  if (n >= 3.8) return "default";
  if (n >= 3.3) return "warn";
  return "bad";
}

export function Stat({
  label,
  value,
  tone = "default",
  sub,
}: {
  label: string;
  value: string;
  tone?: Tone;
  sub?: string;
}) {
  return (
    <div className="card p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${TONE_TEXT[tone]}`}>{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-faint">{sub}</p>}
    </div>
  );
}

export function EmptyState({ label }: { label: string }) {
  return <p className="p-6 text-center text-sm text-faint">{label}</p>;
}

// Histogram distribusi (bar vertikal).
export function Histogram({ data }: { data: { label: string; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="card p-4">
      <div className="flex items-end gap-1.5" style={{ height: 120 }}>
        {data.map((d) => (
          <div key={d.label} className="flex flex-1 flex-col items-center gap-1">
            <span className="text-[10px] text-faint">{d.count || ""}</span>
            <div className="flex w-full flex-1 items-end">
              <div
                className="w-full rounded-t bg-brand/70"
                style={{ height: `${(d.count / max) * 100}%` }}
              />
            </div>
            <span className="truncate text-[9px] text-faint">{d.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Bar bertumpuk horizontal (mis. cepat/lambat/telat per hari).
export interface StackSegment {
  value: number;
  className: string; // mis. "bg-brand"
}
export function StackedBar({ segments }: { segments: StackSegment[] }) {
  const total = Math.max(1, segments.reduce((s, x) => s + x.value, 0));
  return (
    <div className="flex h-5 w-full overflow-hidden rounded bg-surface-2">
      {segments.map((s, i) =>
        s.value > 0 ? (
          <div
            key={i}
            className={s.className}
            style={{ width: `${(s.value / total) * 100}%` }}
            title={String(s.value)}
          />
        ) : null,
      )}
    </div>
  );
}

// Distribusi waktu balas (bar vertikal): hijau = tepat waktu, merah = telat (≥ breach).
export function RtBars({
  bins,
}: {
  bins: { label: string; count: number; pastSla: boolean }[];
}) {
  const max = Math.max(1, ...bins.map((b) => b.count));
  return (
    <div className="flex items-end gap-1.5" style={{ height: 120 }}>
      {bins.map((b) => (
        <div key={b.label} className="flex flex-1 flex-col items-center gap-1">
          <span className="text-[10px] text-faint">{b.count || ""}</span>
          <div className="flex w-full flex-1 items-end">
            <div
              className={`w-full rounded-t ${b.pastSla ? "bg-danger/70" : "bg-brand/70"}`}
              style={{ height: `${(b.count / max) * 100}%` }}
            />
          </div>
          <span className="truncate text-[9px] text-faint">{b.label}</span>
        </div>
      ))}
    </div>
  );
}

// Corong (funnel): bar horizontal proporsional + % konversi antar tahap.
export interface FunnelStep {
  key: string;
  label: string;
  count: number;
  pctOfTotal: number;
  convFromPrev: number | null;
}
export function FunnelBars({ steps }: { steps: FunnelStep[] }) {
  return (
    <div className="space-y-3">
      {steps.map((s, i) => (
        <div key={s.key}>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium text-ink">{s.label}</span>
            <span className="tabular-nums text-muted">
              {s.count.toLocaleString("id-ID")}
              {i > 0 && s.convFromPrev != null && (
                <span className="ml-2 text-faint">{s.convFromPrev}% lanjut</span>
              )}
            </span>
          </div>
          <div className="h-7 w-full overflow-hidden rounded-lg bg-surface-2">
            <div className="h-full rounded-lg bg-brand/70" style={{ width: `${Math.max(2, s.pctOfTotal)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// Donut kategori (SVG) + legend. Palet kategorikal (data-viz) untuk tema gelap.
export interface DonutSegment {
  label: string;
  value: number;
  color: string; // hex
}
export function Donut({
  segments,
  size = 160,
  centerValue,
  centerLabel,
}: {
  segments: DonutSegment[];
  size?: number;
  centerValue?: string;
  centerLabel?: string;
}) {
  const total = Math.max(1, segments.reduce((s, x) => s + x.value, 0));
  const stroke = 16;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const cx = size / 2;
  let offset = 0;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <g transform={`rotate(-90 ${cx} ${cx})`}>
            <circle cx={cx} cy={cx} r={r} fill="none" stroke="var(--color-surface-2)" strokeWidth={stroke} />
            {segments
              .filter((s) => s.value > 0)
              .map((s, i) => {
                const len = (s.value / total) * c;
                const el = (
                  <circle
                    key={i}
                    cx={cx}
                    cy={cx}
                    r={r}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={stroke}
                    strokeDasharray={`${len} ${c - len}`}
                    strokeDashoffset={-offset}
                  />
                );
                offset += len;
                return el;
              })}
          </g>
        </svg>
        {(centerValue || centerLabel) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            {centerValue && <span className="text-xl font-semibold text-ink">{centerValue}</span>}
            {centerLabel && <span className="px-4 text-[10px] leading-tight text-faint">{centerLabel}</span>}
          </div>
        )}
      </div>
      <ul className="flex-1 space-y-1.5 text-xs">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
            <span className="text-muted">{s.label}</span>
            <span className="ml-auto tabular-nums text-ink">{s.value}</span>
            <span className="w-10 shrink-0 text-right tabular-nums text-faint">
              {Math.round((s.value / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Sparkline mini (SVG path) untuk tren KPI.
export function Sparkline({ values, height = 28 }: { values: number[]; height?: number }) {
  if (values.length < 2) return <div style={{ height }} />;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const w = 100;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = height - ((v - min) / range) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" style={{ height }} className="w-full">
      <polyline points={pts} fill="none" stroke="var(--color-brand)" strokeWidth="2" />
    </svg>
  );
}
