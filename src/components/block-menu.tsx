"use client";

import { useEffect, useRef, useState } from "react";

type Scope = "GLOBAL" | "PER_BOT";

// Tombol + dropdown untuk blokir balasan AI dengan pilihan cakupan:
// "bot ini saja" (PER_BOT) atau "semua bot" (GLOBAL). Saat sudah diblokir,
// scope aktif ditandai centang dan muncul opsi "Lepas blokir".
export function BlockMenu({
  blocked,
  scope,
  onBlock,
  onUnblock,
}: {
  blocked: boolean;
  scope: Scope | null;
  onBlock: (scope: Scope) => void;
  onUnblock: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Tutup saat klik di luar atau Escape.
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

  function pickBlock(s: Scope) {
    onBlock(s);
    setOpen(false);
  }
  function pickUnblock() {
    onUnblock();
    setOpen(false);
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
          blocked
            ? "bg-danger-soft text-danger hover:brightness-125"
            : "border border-line-strong text-muted hover:bg-surface-2 hover:text-ink"
        }`}
        title="Atur blokir balasan AI untuk nomor ini"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-3.5 w-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M5.6 5.6l12.8 12.8" strokeLinecap="round" />
        </svg>
        {blocked ? "Diblokir" : "Blokir AI"}
      </button>

      {open && (
        <div
          role="menu"
          className="modal-pop absolute right-0 z-30 mt-2 w-64 rounded-xl border border-line bg-surface p-1 shadow-2xl shadow-black/50"
        >
          <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-faint">
            Blokir balasan AI
          </p>
          <ScopeItem
            label="Hanya bot ini"
            desc="AI bot ini berhenti membalas"
            active={blocked && scope === "PER_BOT"}
            onClick={() => pickBlock("PER_BOT")}
          />
          <ScopeItem
            label="Semua bot"
            desc="Semua akun bot berhenti membalas"
            active={blocked && scope === "GLOBAL"}
            onClick={() => pickBlock("GLOBAL")}
          />
          {blocked && (
            <>
              <div className="my-1 h-px bg-line" />
              <button
                type="button"
                role="menuitem"
                onClick={pickUnblock}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-danger transition-colors hover:bg-danger-soft"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path
                    d="M5 12h14"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Lepas blokir
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ScopeItem({
  label,
  desc,
  active,
  onClick,
}: {
  label: string;
  desc: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
        active ? "bg-danger-soft" : "hover:bg-surface-2"
      }`}
    >
      <span className="min-w-0 flex-1">
        <span
          className={`block text-sm font-medium ${active ? "text-danger" : "text-ink"}`}
        >
          {label}
        </span>
        <span className="block text-[11px] text-faint">{desc}</span>
      </span>
      {active && (
        <svg
          viewBox="0 0 20 20"
          className="mt-0.5 h-4 w-4 shrink-0 text-danger"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M5 10l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  );
}
