"use client";

import Link from "next/link";
import type { SlaActiveItem } from "@/lib/types";

type IconProps = { className?: string };

const BanIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={p.className}>
    <circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" />
  </svg>
);

function jidUser(jid: string): string {
  return jid.split("@")[0].split(":")[0];
}

function fmtAgo(iso: string): string {
  const min = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 1) return "baru saja";
  return `${min} menit lalu`;
}

interface ActiveChatsProps {
  active: SlaActiveItem[];
  isAdmin: boolean;
  onBlacklist: (remoteJid: string, name: string | null) => void;
}

export default function ActiveChats({ active, isAdmin, onBlacklist }: ActiveChatsProps) {
  return (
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
                  onClick={() => onBlacklist(a.remoteJid, a.name)}
                  title="Abaikan dari SLA (blacklist)"
                  className="absolute right-1.5 top-1.5 z-[2] flex h-6 w-6 items-center justify-center rounded-md text-faint opacity-0 transition hover:bg-surface-3 hover:text-danger group-hover:opacity-100"
                >
                  <BanIcon className="h-3.5 w-3.5" />
                </button>
              )}
              <div className="flex items-center gap-2">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-brand" />
                <h3 className="truncate text-[13px] font-semibold text-ink">
                  {a.name ?? `+${jidUser(a.remoteJid)}`}
                </h3>
              </div>
              {a.botName && (
                <div className="mt-0.5 truncate text-[10px] text-muted">Bot: {a.botName}</div>
              )}
              <div className="mt-1 text-[11px] text-faint">{fmtAgo(a.lastMessageAt)}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
