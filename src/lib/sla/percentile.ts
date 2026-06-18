// Percentile sederhana (JS-side) untuk agregasi SLA.
// values tidak harus terurut; fungsi menyalin & mengurutkan.

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[idx];
}

// Distribusi waktu respons (ms) ke 8 bucket untuk histogram.
const EDGES = [30, 60, 120, 180, 300, 600, 1200, Infinity]; // detik (batas atas)
const LABELS = [
  "0-30d",
  "30-60d",
  "1-2m",
  "2-3m",
  "3-5m",
  "5-10m",
  "10-20m",
  "20m+",
];
// Batas bawah tiap bucket (detik) — untuk menandai bin "telat" (≥ breach).
export const BUCKET_LOWER_SEC = [0, 30, 60, 120, 180, 300, 600, 1200];

export function distribution(
  valuesMs: number[],
): { label: string; count: number }[] {
  const buckets = LABELS.map((label) => ({ label, count: 0 }));
  for (const ms of valuesMs) {
    const sec = ms / 1000;
    const idx = EDGES.findIndex((edge) => sec < edge);
    buckets[idx === -1 ? buckets.length - 1 : idx].count++;
  }
  return buckets;
}
