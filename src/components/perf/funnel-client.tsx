"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { EmptyState, FunnelBars, Donut, type FunnelStep } from "@/components/charts";
import { TimeRangeFilter, AgentFilter, rangeQuery, rangeLabel } from "@/components/perf/filters";

interface FunnelData {
  steps: FunnelStep[];
  biggestLeak: { from: string; to: string; drop: number } | null;
  outcomes: {
    ordered: number;
    quoted: number;
    declined: number;
    referred: number;
    fizzled: number;
    other: number;
    total: number;
    resolutionRate: number;
  };
}

// Palet kategorikal untuk donut hasil percakapan (tema gelap).
const OUTCOME_VIEW: { key: keyof FunnelData["outcomes"]; label: string; color: string }[] = [
  { key: "ordered", label: "Jadi order", color: "#2bd576" },
  { key: "quoted", label: "Dapat penawaran", color: "#eab308" },
  { key: "declined", label: "Tidak jadi", color: "#ef4444" },
  { key: "referred", label: "Diteruskan", color: "#38bdf8" },
  { key: "fizzled", label: "Hilang/tak jelas", color: "#94a3b8" },
  { key: "other", label: "Lainnya", color: "#64748b" },
];

export default function FunnelClient() {
  const params = useSearchParams();
  const botId = params.get("botId") || "";
  const q = `${rangeQuery(params, 30)}${botId ? `&botId=${botId}` : ""}`;
  const [data, setData] = useState<FunnelData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [scoring, setScoring] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    return fetch(`/api/scoring/funnel?${q}`)
      .then((r) => r.json())
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, [q]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setIsAdmin(d?.user?.role === "ADMIN"))
      .catch(() => undefined);
  }, []);

  // Backfill: isi skor percakapan yang BELUM dinilai (async di server → balas
  // cepat, ber-guard bersama schedule). Refresh agregat beberapa kali karena skor
  // masuk bertahap di latar belakang.
  async function recompute() {
    setScoring(true);
    const days = Math.min(30, Number(params.get("days")) || 30);
    await fetch(`/api/scoring/backfill?days=${days}&limit=200&async=1`, {
      method: "POST",
    }).catch(() => undefined);
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      await load();
    }
    setScoring(false);
  }

  const oc = data?.outcomes;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-title">Corong Percakapan</h2>
          <p className="text-xs text-muted">Dari chat masuk sampai jadi order, {rangeLabel(params, 30)}</p>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <button
              onClick={recompute}
              disabled={scoring}
              className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-muted transition hover:bg-surface-2 hover:text-ink"
              title="Isi skor percakapan yang belum dinilai agar hasil percakapan (outcome) terisi"
            >
              {scoring ? "Menilai…" : "Nilai semua"}
            </button>
          )}
          <AgentFilter salesOnly />
          <TimeRangeFilter />
        </div>
      </div>

      {loading ? (
        <EmptyState label="Memuat…" />
      ) : !data ? (
        <EmptyState label="Tidak ada data." />
      ) : (
        <>
          {/* Corong */}
          <section className="space-y-2">
            <h3 className="section-title">Tahapan</h3>
            <div className="card p-4">
              <FunnelBars steps={data.steps} />
            </div>
          </section>

          {/* Tahap paling bocor */}
          {data.biggestLeak && (
            <div className="rounded-xl border border-warn/30 bg-warn-soft/40 px-4 py-3 text-sm">
              <span className="font-medium text-ink">Tahap paling bocor: </span>
              <span className="text-warn">{data.biggestLeak.from} → {data.biggestLeak.to}</span>
              <span className="text-muted"> · {data.biggestLeak.drop} percakapan berhenti di sini</span>
            </div>
          )}

          {/* Hasil percakapan */}
          <section className="space-y-2">
            <h3 className="section-title">Hasil Percakapan</h3>
            <div className="card p-4">
              {oc && oc.total > 0 ? (
                <Donut
                  segments={OUTCOME_VIEW.map((v) => ({ label: v.label, value: oc[v.key] as number, color: v.color }))}
                  centerValue={`${oc.resolutionRate}%`}
                  centerLabel="ada kejelasan"
                />
              ) : (
                <p className="py-6 text-center text-xs text-muted">
                  Belum ada hasil percakapan.{" "}
                  {isAdmin ? 'Klik "Nilai semua" untuk mengisi.' : "Akan terisi seiring percakapan dinilai."}
                </p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
