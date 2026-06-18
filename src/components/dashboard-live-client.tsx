"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSocket } from "@/hooks/use-socket";
import SlaThresholdDialog from "@/components/sla-threshold-dialog";
import SlaBlacklistDialog from "@/components/sla-blacklist-dialog";
import KpiStrip from "@/components/dashboard/kpi-strip";
import InsightBanner from "@/components/dashboard/insight-banner";
import PendingQueue from "@/components/dashboard/pending-queue";
import ActiveChats from "@/components/dashboard/active-chats";
import SpeedChart from "@/components/dashboard/speed-chart";
import type { SlaActiveItem, SlaPendingItem } from "@/lib/types";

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

      <InsightBanner insights={insights} isAdmin={isAdmin} onAck={ackInsight} />

      <KpiStrip pending={pending} sla={sla} thresholds={thresholds} />

      <SpeedChart sla={sla} thresholds={thresholds} />

      {/* Lane bawah: Belum Dibalas (kiri, lebar) + Sedang Chat (kanan) */}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[3fr_1fr]">
        <PendingQueue
          pending={pending}
          thresholds={thresholds}
          isAdmin={isAdmin}
          nowTs={nowTs}
          fetchedAtRef={fetchedAtRef}
          deadAir={deadAir}
          onBlacklist={blacklist}
          isPriorityFs={isPriorityFs}
          onToggleFs={() => toggleFs(priorityRef.current)}
          priorityRef={priorityRef}
        />

        <ActiveChats active={active} isAdmin={isAdmin} onBlacklist={blacklist} />
      </div>
    </div>
  );
}
