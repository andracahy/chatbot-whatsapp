"use client";

import { useMemo, useState } from "react";
import { ymd } from "@/components/perf/filters";

// Date-range picker mandiri (tanpa date-fns/lucide): grid bulan Senin-start,
// pilih rentang (klik awal → klik akhir), preset cepat. Pakai token tema.

const WEEKDAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
function sameDay(a: Date, b: Date): boolean {
  return ymd(a) === ymd(b);
}
function buildGrid(viewMonth: Date): Date[] {
  const first = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
  const firstDow = (first.getDay() + 6) % 7; // Senin = 0
  const gridStart = addDays(first, -firstDow);
  return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
}

export default function DateRangeDialog({
  initialFrom,
  initialTo,
  onClose,
  onApply,
}: {
  initialFrom: string;
  initialTo: string;
  onClose: () => void;
  onApply: (from: string, to: string) => void;
}) {
  const [start, setStart] = useState<Date | null>(() => startOfDay(new Date(`${initialFrom}T00:00:00`)));
  const [end, setEnd] = useState<Date | null>(() => startOfDay(new Date(`${initialTo}T00:00:00`)));
  const [viewMonth, setViewMonth] = useState<Date>(() => {
    const d = new Date(`${initialFrom}T00:00:00`);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const grid = useMemo(() => buildGrid(viewMonth), [viewMonth]);
  const effEnd = end ?? start;
  const today = startOfDay(new Date());

  function clickDay(day: Date) {
    if (!start || (start && end)) {
      setStart(day);
      setEnd(null);
    } else if (day < start) {
      setEnd(start);
      setStart(day);
    } else {
      setEnd(day);
    }
  }

  function applyPreset(s: Date, e: Date) {
    setStart(startOfDay(s));
    setEnd(startOfDay(e));
    setViewMonth(new Date(s.getFullYear(), s.getMonth(), 1));
  }

  const presets: { label: string; range: () => [Date, Date] }[] = [
    { label: "Hari ini", range: () => [today, today] },
    { label: "Kemarin", range: () => [addDays(today, -1), addDays(today, -1)] },
    { label: "7 hari", range: () => [addDays(today, -6), today] },
    { label: "14 hari", range: () => [addDays(today, -13), today] },
    { label: "30 hari", range: () => [addDays(today, -29), today] },
    { label: "Bulan ini", range: () => [new Date(today.getFullYear(), today.getMonth(), 1), today] },
  ];

  const dayCount = start && effEnd ? Math.round((startOfDay(effEnd).getTime() - startOfDay(start).getTime()) / 86_400_000) + 1 : 0;

  return (
    <div
      className="modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="modal-pop flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full shrink-0 bg-gradient-to-r from-brand/0 via-brand to-brand/0" />
        <div className="flex shrink-0 items-center gap-2 border-b border-line px-5 py-4">
          <h2 className="font-semibold leading-tight text-ink">Pilih rentang tanggal</h2>
          <button
            onClick={onClose}
            className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-faint transition hover:bg-surface-2 hover:text-ink"
            aria-label="Tutup"
          >
            ✕
          </button>
        </div>

        <div className="flex flex-col sm:flex-row">
          {/* Preset cepat */}
          <div className="flex shrink-0 flex-wrap gap-1.5 border-b border-line p-3 sm:w-32 sm:flex-col sm:border-b-0 sm:border-r">
            {presets.map((p) => (
              <button
                key={p.label}
                onClick={() => {
                  const [s, e] = p.range();
                  applyPreset(s, e);
                }}
                className="rounded-lg px-3 py-1.5 text-left text-[13px] text-muted transition hover:bg-surface-2 hover:text-ink"
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Kalender */}
          <div className="flex-1 p-4">
            <div className="mb-3 flex items-center justify-between">
              <button
                onClick={() => setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
                className="grid h-7 w-7 place-items-center rounded-md text-muted transition hover:bg-surface-2 hover:text-ink"
                aria-label="Bulan sebelumnya"
              >
                ‹
              </button>
              <span className="text-sm font-semibold text-ink">
                {MONTHS[viewMonth.getMonth()]} {viewMonth.getFullYear()}
              </span>
              <button
                onClick={() => setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
                className="grid h-7 w-7 place-items-center rounded-md text-muted transition hover:bg-surface-2 hover:text-ink"
                aria-label="Bulan berikutnya"
              >
                ›
              </button>
            </div>

            <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-medium uppercase tracking-wide text-faint">
              {WEEKDAYS.map((w) => (
                <span key={w} className="py-1">{w}</span>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {grid.map((day) => {
                const inMonth = day.getMonth() === viewMonth.getMonth();
                const isStart = !!(start && sameDay(day, start));
                const isEnd = !!(effEnd && sameDay(day, effEnd));
                const isEndpoint = isStart || isEnd;
                const single = !!(start && effEnd && sameDay(start, effEnd));
                const inRange = !!(start && effEnd) && day >= startOfDay(start) && day <= startOfDay(effEnd);

                let band = "";
                if (inRange && !single) {
                  if (isStart) band = "left-1/2 right-0";
                  else if (isEnd) band = "left-0 right-1/2";
                  else band = "left-0 right-0";
                }

                return (
                  <button
                    key={ymd(day)}
                    onClick={() => clickDay(day)}
                    className="relative grid h-9 place-items-center text-[13px]"
                  >
                    {band && <span aria-hidden className={`absolute inset-y-0.5 bg-brand/15 ${band}`} />}
                    <span
                      className={`relative z-10 grid h-8 w-8 place-items-center rounded-full transition ${
                        isEndpoint
                          ? "bg-brand font-semibold text-bg"
                          : inMonth
                            ? "text-ink hover:bg-surface-2"
                            : "text-faint hover:bg-surface-2"
                      } ${!isEndpoint && sameDay(day, today) ? "ring-1 ring-inset ring-brand/50" : ""}`}
                    >
                      {day.getDate()}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted">
            {start ? (
              <>
                <span className="text-ink">{start.getDate()} {MONTHS[start.getMonth()].slice(0, 3)}</span>
                {effEnd && !sameDay(start, effEnd) && (
                  <> – <span className="text-ink">{effEnd.getDate()} {MONTHS[effEnd.getMonth()].slice(0, 3)}</span></>
                )}
                {" · "}
                <span className="text-brand">{dayCount} hari</span>
              </>
            ) : (
              "Belum ada tanggal dipilih"
            )}
          </p>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-line bg-surface px-3.5 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              Batal
            </button>
            <button
              disabled={!start}
              onClick={() => start && onApply(ymd(start), ymd(effEnd ?? start))}
              className="btn-primary disabled:opacity-40"
            >
              Terapkan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
