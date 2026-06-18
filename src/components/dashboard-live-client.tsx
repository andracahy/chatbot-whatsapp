"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSocket } from "@/hooks/use-socket";
import { fmtMs, fmtWait } from "@/components/charts";
import SlaThresholdDialog from "@/components/sla-threshold-dialog";
import SlaBlacklistDialog from "@/components/sla-blacklist-dialog";
import type { SlaActiveItem, SlaPendingItem, SlaTier } from "@/lib/types";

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

interface InsightItem {
  id: string;
  kind: string;
  severity: "INFO" | "WARN" | "CRIT";
  title: string;
  detail: string | null;
  narrative: string | null;
}

// ---- Ikon inline (project tidak pakai lucide; ikut pola sidebar) ----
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
  check: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
      <path d="m5 13 4 4L19 7" />
    </svg>
  ),
  chevron: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  ),
  expand: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
      <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" />
    </svg>
  ),
  shrink: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
      <path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" />
    </svg>
  ),
  sliders: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
      <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
    </svg>
  ),
  ban: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
      <circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" />
    </svg>
  ),
};

// ---- Tone per-tier (token tema, bukan hardcode) ----
const TILE_TONE: Record<SlaTier, string> = {
  breach: "border-danger/40 bg-danger-soft",
  warning: "border-warn/40 bg-warn-soft",
  ok: "border-line bg-surface-2/60",
};
const DOT: Record<SlaTier, string> = { breach: "bg-danger", warning: "bg-warn", ok: "bg-brand" };
const ACCENT: Record<SlaTier, string> = { breach: "text-danger", warning: "text-warn", ok: "text-brand" };
const BAR: Record<SlaTier, string> = { breach: "bg-danger/70", warning: "bg-warn/70", ok: "bg-brand/70" };

// Batas bawah tiap bucket distribusi (detik) — sejajar EDGES di lib/sla/percentile.ts.
const BUCKET_LOWER_SEC = [0, 30, 60, 120, 180, 300, 600, 1200];

function jidUser(jid: string): string {
  return jid.split("@")[0].split(":")[0];
}

// "x menit lalu" untuk Sedang Chat (aktivitas selalu ≤1 jam dari server).
function fmtAgo(iso: string): string {
  const min = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 1) return "baru saja";
  return `${min} menit lalu`;
}

function PulseDot({ connected }: { connected: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs font-medium">
      <span className="relative inline-flex h-2.5 w-2.5">
        <span className={`absolute inset-0 inline-flex h-full w-full animate-ping rounded-full opacity-60 ${connected ? "bg-brand" : "bg-warn"}`} />
        <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${connected ? "bg-brand" : "bg-warn"}`} />
      </span>
      <span className={connected ? "text-brand" : "text-warn"}>
        {connected ? "Tersambung · update otomatis" : "Mencoba sambung ulang…"}
      </span>
    </span>
  );
}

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

export default function DashboardLiveClient() {
  const [sla, setSla] = useState<SlaData | null>(null);
  const [pending, setPending] = useState<SlaPendingItem[]>([]);
  const [active, setActive] = useState<SlaActiveItem[]>([]);
  const [thresholds, setThresholds] = useState({ warningMs: 180_000, breachMs: 300_000 });
  const [deadAir, setDeadAir] = useState(0);
  const [connected, setConnected] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [dialog, setDialog] = useState<"none" | "threshold" | "blacklist">("none");
  const [insights, setInsights] = useState<InsightItem[]>([]);
  const [nowTs, setNowTs] = useState(0); // tick 1s → re-render counter

  // Fullscreen: 'page' (seluruh dashboard) vs 'priority' (fokus antrean saja).
  const pageRef = useRef<HTMLDivElement>(null);
  const priorityRef = useRef<HTMLElement>(null);
  const [fsTarget, setFsTarget] = useState<"none" | "page" | "priority">("none");
  const isPageFs = fsTarget === "page";
  const isPriorityFs = fsTarget === "priority";

  const toggleFs = useCallback(async (ref: HTMLElement | null) => {
    if (!ref) return;
    if (document.fullscreenElement === ref) await document.exitFullscreen();
    else await ref.requestFullscreen().catch(() => undefined);
  }, []);

  useEffect(() => {
    const onChange = () => {
      const el = document.fullscreenElement;
      if (!el) setFsTarget("none");
      else if (el === priorityRef.current) setFsTarget("priority");
      else setFsTarget("page");
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Ringkasan SLA + dead-air. Metrik selalu pakai businessHoursMs yang sudah
  // dihitung per-bot saat tracking → bot dengan jam kerja aktif ikut jam kerja,
  // bot tanpa jam kerja ikut wall-clock. Tak perlu toggle global.
  // Catatan: compliance/distribusi dihitung server pakai thresholds → wajib
  // refetch saat ambang diubah (lihat onSaved dialog Setting SLA).
  const aliveRef = useRef(true);
  const loadSummary = useCallback(() => {
    return Promise.all([
      fetch("/api/sla?days=7&businessHours=1").then((r) => r.json()),
      fetch("/api/sla/dead-air").then((r) => r.json()),
    ])
      .then(([s, da]) => {
        if (!aliveRef.current) return;
        setSla(s);
        setDeadAir(da.openCount ?? 0);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  // Antrean "Belum Dibalas": server beri elapsedMs jam-kerja + ticking. Client
  // hanya menambah delta wall-clock sejak fetch saat ticking → counter live tanpa
  // divergen. Socket = sinyal invalidasi (refetch dikoalesir).
  const fetchedAtRef = useRef(0);
  const loadPending = useCallback(() => {
    return fetch("/api/sla/pending")
      .then((r) => r.json())
      .then((d) => {
        if (!aliveRef.current) return;
        setPending(d.pending ?? []);
        setActive(d.active ?? []);
        if (d.thresholds) setThresholds(d.thresholds);
        fetchedAtRef.current = Date.now();
        setNowTs(Date.now());
      })
      .catch(() => undefined);
  }, []);

  // Role untuk gating kontrol admin (ambang/blacklist/abaikan).
  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setIsAdmin(d?.user?.role === "ADMIN"))
      .catch(() => undefined);
  }, []);

  // Insight proaktif (L5) — temuan terbuka.
  useEffect(() => {
    fetch("/api/insights?state=OPEN")
      .then((r) => r.json())
      .then((d) => setInsights(d?.insights ?? []))
      .catch(() => undefined);
  }, []);

  const ackInsight = useCallback(async (id: string) => {
    setInsights((prev) => prev.filter((x) => x.id !== id));
    await fetch(`/api/insights/${id}`, { method: "PATCH" }).catch(() => undefined);
  }, []);

  // Blacklist cepat dari kartu (admin) → POST exclusion → refetch.
  // Guard in-flight: cegah dua klik cepat balapan (sebelum dedup server terlihat).
  const blacklistingRef = useRef<Set<string>>(new Set());
  const blacklist = useCallback(
    async (remoteJid: string, name: string | null) => {
      if (blacklistingRef.current.has(remoteJid)) return;
      blacklistingRef.current.add(remoteJid);
      try {
        await fetch("/api/sla/exclusions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: remoteJid, scope: "GLOBAL", label: name ?? undefined }),
        });
        await loadPending();
      } catch {
        // abaikan; refetch berikutnya menyelaraskan
      } finally {
        blacklistingRef.current.delete(remoteJid);
      }
    },
    [loadPending],
  );

  const refetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleRefetch = useCallback(() => {
    if (refetchTimer.current) return;
    refetchTimer.current = setTimeout(() => {
      refetchTimer.current = null;
      loadPending();
    }, 1200);
  }, [loadPending]);

  useEffect(() => {
    aliveRef.current = true;
    loadPending();
    const poll = setInterval(loadPending, 60_000);
    const tick = setInterval(() => setNowTs(Date.now()), 1000);
    return () => {
      aliveRef.current = false;
      clearInterval(poll);
      clearInterval(tick);
      if (refetchTimer.current) clearTimeout(refetchTimer.current);
    };
  }, [loadPending]);

  useSocket({
    onMessage: () => scheduleRefetch(),
    onSlaAlert: () => scheduleRefetch(),
    onConnectionChange: setConnected,
  });

  const displayedMs = (p: SlaPendingItem): number =>
    p.ticking ? p.elapsedMs + Math.max(0, nowTs - fetchedAtRef.current) : p.elapsedMs;
  const tierOf = (ms: number): SlaTier =>
    ms > thresholds.breachMs ? "breach" : ms > thresholds.warningMs ? "warning" : "ok";

  const compliance = sla?.summary.compliance ?? 100;
  const complianceTone =
    compliance >= 90 ? "text-brand" : compliance >= 70 ? "text-warn" : "text-danger";
  const fmtMin = (ms: number) => `${Math.round(ms / 60000)}m`;
  const distMax = Math.max(1, ...(sla?.distribution.map((d) => d.count) ?? [1]));
  const hasDist = (sla?.distribution.some((d) => d.count > 0)) ?? false;

  return (
    <div
      ref={pageRef}
      className={`flex flex-col gap-4 p-4 sm:p-6 lg:h-full lg:overflow-hidden ${
        isPageFs ? "h-screen overflow-hidden bg-bg" : ""
      }`}
    >
      {/* Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold tracking-tight text-ink">Dashboard</h1>
          <PulseDot connected={connected} />
          <span className="hidden text-xs text-faint sm:inline">mengikuti jam kerja tiap bot</span>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setDialog("threshold")}
                title="Setting SLA (ambang menit)"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-muted transition hover:bg-surface-2 hover:text-ink"
              >
                <I.sliders className="h-3.5 w-3.5" />
                Setting SLA
              </button>
              <button
                type="button"
                onClick={() => setDialog("blacklist")}
                title="Kelola blacklist SLA"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-muted transition hover:bg-surface-2 hover:text-ink"
              >
                <I.ban className="h-3.5 w-3.5" />
                Blacklist
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => toggleFs(pageRef.current)}
            title={isPageFs ? "Keluar fullscreen (Esc)" : "Fullscreen"}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            {isPageFs ? <I.shrink className="h-3.5 w-3.5" /> : <I.expand className="h-3.5 w-3.5" />}
            {isPageFs ? "Keluar" : "Full Screen"}
          </button>
        </div>
      </header>

      {dialog === "threshold" && (
        <SlaThresholdDialog
          current={thresholds}
          onClose={() => setDialog("none")}
          onSaved={() => {
            loadPending();
            loadSummary();
          }}
        />
      )}
      {dialog === "blacklist" && (
        <SlaBlacklistDialog onClose={() => setDialog("none")} onChanged={loadPending} />
      )}

      {/* Insight proaktif (L5) */}
      {insights.length > 0 && (
        <section className="shrink-0 space-y-2">
          {insights.map((it) => (
            <div
              key={it.id}
              className={`flex items-start gap-3 rounded-xl border px-4 py-2.5 ${
                it.severity === "CRIT" ? "border-danger/30 bg-danger-soft/40" : "border-warn/30 bg-warn-soft/40"
              }`}
            >
              <span className={`mt-0.5 shrink-0 ${it.severity === "CRIT" ? "text-danger" : "text-warn"}`}>
                <I.pulse className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">{it.title}</p>
                <p className="text-xs text-muted">{it.narrative ?? it.detail}</p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => ackInsight(it.id)}
                  className="shrink-0 rounded-lg px-2 py-1 text-[11px] text-muted transition hover:bg-surface-2 hover:text-ink"
                >
                  Tandai dibaca
                </button>
              )}
            </div>
          ))}
        </section>
      )}

      {/* KPI strip */}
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

      {/* Kecepatan Balas chart */}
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
          <div className="flex items-stretch gap-2 text-xs">
            <div className={`rounded-lg border px-3 py-1 ${sla && sla.summary.breaches > 0 ? "border-danger/30 bg-danger-soft" : "border-line bg-bg-soft"}`}>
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

      {/* Lane bawah: Belum Dibalas (kiri, lebar) + Sedang Chat (kanan) */}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[3fr_1fr]">
        {/* Belum Dibalas — urgent lane / all-clear */}
        <section
          ref={priorityRef}
          className={`flex min-h-0 flex-col rounded-2xl border p-3 transition-colors ${
            isPriorityFs ? "h-screen bg-bg p-4" : ""
          } ${pending.length === 0 ? "border-line bg-surface/40" : "border-danger/30 bg-danger-soft/40"}`}
        >
          <div className="mb-2 flex shrink-0 items-center gap-2">
            <span className={pending.length === 0 ? "text-brand" : "text-danger"}>●</span>
            <h2 className="text-sm font-semibold text-ink">Belum Dibalas</h2>
            {pending.length > 0 && (
              <span className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-danger-soft px-1.5 text-xs font-semibold text-danger">
                {pending.length}
              </span>
            )}
            {deadAir > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-danger">
                {deadAir} dead-air
              </span>
            )}
            <button
              type="button"
              onClick={() => toggleFs(priorityRef.current)}
              title={isPriorityFs ? "Keluar fullscreen (Esc)" : "Fokus antrean (fullscreen)"}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              {isPriorityFs ? <I.shrink className="h-3 w-3" /> : <I.expand className="h-3 w-3" />}
              {isPriorityFs ? "Keluar" : "Fokus"}
            </button>
          </div>

          {pending.length === 0 ? (
            <div className="flex min-h-[160px] flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-brand-soft ring-1 ring-brand-line">
                <I.check className="h-6 w-6 text-brand" />
              </span>
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-ink">Semua chat sudah dibalas</p>
                <p className="text-xs text-muted">Tidak ada yang menunggu balasan saat ini.</p>
              </div>
            </div>
          ) : (
            <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
              {pending.map((p) => {
                const ms = displayedMs(p);
                const tier = tierOf(ms);
                return (
                  <div
                    key={p.conversationId}
                    className={`group relative rounded-xl border p-2.5 transition-all hover:bg-surface-2 ${TILE_TONE[tier]}`}
                  >
                    <Link
                      href={`/dashboard/chat?c=${encodeURIComponent(p.conversationId)}`}
                      aria-label="Buka percakapan"
                      className="absolute inset-0 z-[1] rounded-xl"
                    />
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => blacklist(p.remoteJid, p.name)}
                        title="Abaikan dari SLA (blacklist)"
                        className="absolute right-1.5 top-1.5 z-[2] flex h-6 w-6 items-center justify-center rounded-md text-faint opacity-0 transition hover:bg-surface-3 hover:text-danger group-hover:opacity-100"
                      >
                        <I.ban className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`inline-block h-1.5 w-1.5 rounded-full ${DOT[tier]}`} />
                          <h3 className="truncate text-[13px] font-semibold text-ink">
                            {p.name ?? `+${jidUser(p.remoteJid)}`}
                          </h3>
                        </div>
                        {!p.ticking && (
                          <div className="mt-0.5 text-[10px] text-faint">di luar jam kerja · jeda</div>
                        )}
                      </div>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <span className={`flex items-center gap-1.5 text-[11px] font-medium tabular-nums ${ACCENT[tier]}`}>
                        <I.clock className="h-3 w-3" />
                        {fmtWait(ms)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Sedang Chat — percakapan aktif ≤1 jam (bukan pending, bukan blacklist) */}
        <section className="flex min-h-0 flex-col rounded-2xl border border-line bg-surface/40 p-3">
          <div className="mb-2 flex shrink-0 items-center gap-2">
            <span className="text-brand">●</span>
            <h2 className="text-sm font-semibold text-ink">Sedang Chat</h2>
            {active.length > 0 && (
              <span className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-brand-soft px-1.5 text-xs font-semibold text-brand">
                {active.length}
              </span>
            )}
          </div>

          {active.length === 0 ? (
            <div className="flex min-h-[120px] flex-1 items-center justify-center py-6 text-center text-xs text-muted">
              Belum ada chat aktif.
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
              {active.map((a) => (
                <div
                  key={a.conversationId}
                  className="group relative rounded-xl border border-line bg-surface-2/60 p-2.5 transition-all hover:bg-surface-2"
                >
                  <Link
                    href={`/dashboard/chat?c=${encodeURIComponent(a.conversationId)}`}
                    aria-label="Buka percakapan"
                    className="absolute inset-0 z-[1] rounded-xl"
                  />
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => blacklist(a.remoteJid, a.name)}
                      title="Abaikan dari SLA (blacklist)"
                      className="absolute right-1.5 top-1.5 z-[2] flex h-6 w-6 items-center justify-center rounded-md text-faint opacity-0 transition hover:bg-surface-3 hover:text-danger group-hover:opacity-100"
                    >
                      <I.ban className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-brand" />
                    <h3 className="truncate text-[13px] font-semibold text-ink">
                      {a.name ?? `+${jidUser(a.remoteJid)}`}
                    </h3>
                  </div>
                  <div className="mt-1 text-[11px] text-faint">{fmtAgo(a.lastMessageAt)}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
