// Tren harian rata-rata skor (composite/dimensi) dari TranscriptScore untuk
// Sparkline. Bucket per-hari (rolling, oldest→newest kiri-ke-kanan); cukup untuk
// bentuk tren, tak perlu presisi batas tengah malam.

import { readStoredScore } from "@/lib/scoring/schema";

interface ScoreRow {
  scoredAt: Date;
  scores: unknown;
}

export function dailySeries(
  rows: ScoreRow[],
  days: number,
  key = "composite",
  untilMs: number = Date.now(),
): number[] {
  const buckets = Array.from({ length: days }, () => ({ sum: 0, n: 0 }));
  for (const r of rows) {
    const ageDays = Math.floor((untilMs - r.scoredAt.getTime()) / 86_400_000);
    if (ageDays < 0 || ageDays >= days) continue;
    const idx = days - 1 - ageDays;
    const v = (readStoredScore(r.scores) as unknown as Record<string, unknown>)[key];
    if (typeof v === "number") {
      buckets[idx].sum += v;
      buckets[idx].n += 1;
    }
  }
  return buckets.map((b) => (b.n ? Math.round((b.sum / b.n) * 100) / 100 : 0));
}
