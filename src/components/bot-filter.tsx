"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { BotStatus } from "@prisma/client";
import { ROLE_LABELS, type BotView } from "@/lib/types";

// Warna titik status — selaras dengan StatusBadge (brand/warn/info/muted/danger).
const DOT: Record<BotStatus, string> = {
  CONNECTED: "bg-brand",
  QR: "bg-warn",
  CONNECTING: "bg-info",
  DISCONNECTED: "bg-faint",
  LOGGED_OUT: "bg-danger",
  ERROR: "bg-danger",
};

export function BotFilter({
  bots,
  value,
  onChange,
}: {
  bots: BotView[];
  value: string;
  onChange: (botId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = bots.find((b) => b.id === value) ?? null;

  // Tutup saat klik di luar atau tekan Escape.
  useEffect(() => {
    if (!open) return;
    function onPointer(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function pick(botId: string) {
    onChange(botId);
    setOpen(false);
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        className={`flex w-full items-center gap-2 rounded-xl border bg-surface-2 px-3 py-2 text-sm transition-colors ${
          open
            ? "border-brand ring-3 ring-brand-soft"
            : "border-line hover:border-line-strong"
        }`}
      >
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${
            selected ? DOT[selected.status] : "bg-muted"
          }`}
        />
        <span className="min-w-0 flex-1 truncate text-left text-ink">
          {selected ? selected.name : "Semua bot"}
        </span>
        {selected && (
          <span className="shrink-0 text-[11px] text-faint">
            {ROLE_LABELS[selected.role]}
          </span>
        )}
        <svg
          viewBox="0 0 20 20"
          className={`h-4 w-4 shrink-0 text-faint transition-transform ${
            open ? "rotate-180" : ""
          }`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 z-20 mt-2 max-h-72 overflow-y-auto rounded-2xl border border-line bg-surface p-1 shadow-2xl shadow-black/40"
        >
          <Item
            label="Semua bot"
            dot="bg-muted"
            active={value === ""}
            onClick={() => pick("")}
          />
          {bots.map((b) => (
            <Item
              key={b.id}
              label={b.name}
              meta={ROLE_LABELS[b.role]}
              dot={DOT[b.status]}
              active={value === b.id}
              onClick={() => pick(b.id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function Item({
  label,
  meta,
  dot,
  active,
  onClick,
}: {
  label: string;
  meta?: string;
  dot: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <li role="option" aria-selected={active}>
      <button
        type="button"
        onClick={onClick}
        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
          active ? "bg-brand-soft text-ink" : "text-muted hover:bg-surface-2"
        }`}
      >
        <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {meta && <span className="shrink-0 text-[11px] text-faint">{meta}</span>}
        {active && (
          <svg
            viewBox="0 0 20 20"
            className="h-4 w-4 shrink-0 text-brand"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M5 10l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
    </li>
  );
}
