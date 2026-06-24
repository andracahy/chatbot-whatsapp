"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select } from "@/components/ui/select";
import DateRangeDialog from "@/components/perf/date-range-dialog";
import { isSalesRole } from "@/lib/scoring/schema";

// Filter analitik berbasis query-param (link shareable, back/forward jalan).
// Rentang waktu: preset `days=N` (rolling) atau `from`/`to` (YYYY-MM-DD) untuk
// "Hari ini" & Custom. Backend baca via `resolveRange` (lib/perf-range.ts).

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function todayStr(): string {
  return ymd(new Date());
}
function fmtDay(s: string): string {
  const d = new Date(`${s}T00:00:00`);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
function rangeText(from: string, to: string): string {
  return from === to ? fmtDay(from) : `${fmtDay(from)} – ${fmtDay(to)}`;
}

// Query fragment untuk fetch: `from=..&to=..` (custom/hari ini) atau `days=N`.
export function rangeQuery(params: URLSearchParams, defaultDays = 30): string {
  const from = params.get("from");
  const to = params.get("to");
  if (from) return `from=${from}${to ? `&to=${to}` : ""}`;
  const days = Number(params.get("days")) || defaultDays;
  return `days=${days}`;
}

// Label manusiawi untuk header.
export function rangeLabel(params: URLSearchParams, defaultDays = 30): string {
  const from = params.get("from");
  const to = params.get("to");
  if (from) {
    if (from === todayStr() && (!to || to === from)) return "hari ini";
    return rangeText(from, to || from);
  }
  const days = Number(params.get("days")) || defaultDays;
  return `${days} hari terakhir`;
}

function useParamsSetter() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (kv: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(kv)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    router.replace(`${pathname}?${next.toString()}`);
  };
}

const PRESETS = [7, 30, 90] as const;

export function TimeRangeFilter() {
  const params = useSearchParams();
  const setParams = useParamsSetter();
  const [pickerOpen, setPickerOpen] = useState(false);

  const from = params.get("from");
  const to = params.get("to");
  const days = Number(params.get("days")) || 30;
  const today = todayStr();
  const isToday = from === today && (!to || to === today);
  const isCustom = !!from && !isToday;
  const isPreset = !from;

  const btn = (active: boolean) =>
    `rounded-lg px-3 py-1.5 text-xs font-medium transition ${
      active ? "bg-brand-soft text-brand" : "text-muted hover:bg-surface-2"
    }`;

  return (
    <>
      <div className="flex flex-wrap items-center gap-1">
        <button onClick={() => setParams({ from: today, to: today, days: null })} className={btn(isToday)}>
          Hari ini
        </button>
        {PRESETS.map((r) => (
          <button
            key={r}
            onClick={() => setParams({ days: String(r), from: null, to: null })}
            className={btn(isPreset && days === r)}
          >
            {r} hari
          </button>
        ))}
        <button
          onClick={() => setPickerOpen(true)}
          className={`${btn(isCustom)} inline-flex items-center gap-1.5`}
          title="Pilih rentang tanggal sendiri"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
          {isCustom ? rangeText(from!, to || from!) : "Custom"}
        </button>
      </div>

      {pickerOpen && (
        <DateRangeDialog
          initialFrom={from || today}
          initialTo={to || from || today}
          onClose={() => setPickerOpen(false)}
          onApply={(f, t) => {
            setParams({ from: f, to: t, days: null });
            setPickerOpen(false);
          }}
        />
      )}
    </>
  );
}

// salesOnly: hanya tampilkan bot role SALES (mis. halaman Funnel — non-sales tak
// menghasilkan order, jadi memilihnya tak bermakna).
export function AgentFilter({ salesOnly = false }: { salesOnly?: boolean }) {
  const params = useSearchParams();
  const setParams = useParamsSetter();
  const botId = params.get("botId") ?? "";
  const [bots, setBots] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    fetch("/api/bots")
      .then((r) => r.json())
      .then((d) =>
        setBots(
          (d.bots ?? [])
            .filter((b: { role: string }) => !salesOnly || isSalesRole(b.role))
            .map((b: { id: string; name: string }) => ({ id: b.id, name: b.name })),
        ),
      )
      .catch(() => undefined);
  }, [salesOnly]);

  // Bila botId terpilih ternyata bukan sales (mis. dari URL lama), bersihkan agar
  // tak query bot non-sales yang pasti kosong di funnel.
  useEffect(() => {
    if (salesOnly && botId && bots.length > 0 && !bots.some((b) => b.id === botId)) {
      setParams({ botId: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salesOnly, botId, bots]);

  const options = [
    { value: "", label: "Semua bot" },
    ...bots.map((b) => ({ value: b.id, label: b.name })),
  ];

  return (
    <div className="w-40">
      <Select
        value={botId}
        onChange={(v) => setParams({ botId: v || null })}
        options={options}
        placeholder="Semua bot"
      />
    </div>
  );
}
