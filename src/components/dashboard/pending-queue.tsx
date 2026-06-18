"use client";

import Link from "next/link";
import { fmtWait } from "@/components/charts";
import type { SlaPendingItem, SlaTier } from "@/lib/types";

const TILE_TONE: Record<SlaTier, string> = {
  breach: "border-danger/40 bg-danger-soft",
  warning: "border-warn/40 bg-warn-soft",
  ok: "border-line bg-surface-2/60",
};
const DOT: Record<SlaTier, string> = { breach: "bg-danger", warning: "bg-warn", ok: "bg-brand" };
const ACCENT: Record<SlaTier, string> = { breach: "text-danger", warning: "text-warn", ok: "text-brand" };

type IconProps = { className?: string };

const I = {
  clock: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
      <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
    </svg>
  ),
  check: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
      <path d="m5 13 4 4L19 7" />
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
  ban: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
      <circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" />
    </svg>
  ),
};

function jidUser(jid: string): string {
  return jid.split("@")[0].split(":")[0];
}

interface PendingQueueProps {
  pending: SlaPendingItem[];
  thresholds: { warningMs: number; breachMs: number };
  isAdmin: boolean;
  nowTs: number;
  fetchedAtRef: React.RefObject<number>;
  deadAir: number;
  onBlacklist: (remoteJid: string, name: string | null) => void;
  isPriorityFs: boolean;
  onToggleFs: () => void;
  priorityRef: React.RefObject<HTMLElement | null>;
}

export default function PendingQueue({
  pending,
  thresholds,
  isAdmin,
  nowTs,
  fetchedAtRef,
  deadAir,
  onBlacklist,
  isPriorityFs,
  onToggleFs,
  priorityRef,
}: PendingQueueProps) {
  const displayedMs = (p: SlaPendingItem): number =>
    p.ticking ? p.elapsedMs + Math.max(0, nowTs - fetchedAtRef.current) : p.elapsedMs;

  const tierOf = (ms: number): SlaTier =>
    ms > thresholds.breachMs ? "breach" : ms > thresholds.warningMs ? "warning" : "ok";

  return (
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
          onClick={onToggleFs}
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
                    onClick={() => onBlacklist(p.remoteJid, p.name)}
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
  );
}
