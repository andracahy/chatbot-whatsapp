// SUMBER KEBENARAN TUNGGAL untuk bentuk JSON `TranscriptScore.scores`.
// Sebelumnya tiap pembaca (transcripts, detail, eval, leaderboard, agents, funnel)
// nge-cast `scores as Record<string, unknown>` dengan akses ad-hoc → ganti 1 key =
// rusak senyap di banyak file. Semua baca/tulis kini lewat helper di sini.

export const OUTCOMES = [
  "ordered", "quoted", "declined", "referred", "fizzled", "info_only", "awaiting", "unknown",
] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const FAILURE_REASONS = [
  "no_followup", "quote_not_sent", "price_too_high", "out_of_stock",
  "wrong_product", "customer_ghost", "slow_response", "other",
] as const;

export const KPI_DIMS = ["helpfulness", "clarity", "politeness", "resolution"] as const;
export type KpiDim = (typeof KPI_DIMS)[number];

// Role yang punya sinyal khusus-sales: product_knowledge + outcome/failureReason
// (corong order) + funnel. SALES_INTERNAL = komunikasi internal (bukan order) →
// diperlakukan seperti admin/support: hanya 4 KPI inti. Sumber kebenaran tunggal.
export const SALES_ROLES = ["SALES"] as const;
export function isSalesRole(role: string): boolean {
  return (SALES_ROLES as readonly string[]).includes(role);
}

export const KPI_LABEL: Record<KpiDim, string> = {
  helpfulness: "Membantu", clarity: "Kejelasan", politeness: "Kesopanan", resolution: "Tuntas",
};

export interface KpiReason {
  why: string | null;
  cites: number[];
}
export interface AiSnapshot {
  helpfulness: number;
  clarity: number;
  politeness: number;
  resolution: number;
  composite: number;
  outcome: Outcome;
}
export interface SegmentInfo {
  scored: number; // turn yang dinilai (segmen terakhir)
  total: number; // total pesan berteks di percakapan
  partial: boolean; // true bila hanya sebagian percakapan dinilai
}

export interface ParsedScore {
  helpfulness: number;
  clarity: number;
  politeness: number;
  resolution: number;
  // Dimensi opsional KHUSUS SALES: null = N/A (tak ada bahasan produk) ATAU
  // non-sales (tak dinilai). TIDAK dilebur ke composite — metrik sales terpisah.
  productKnowledge: number | null;
  productKnowledgeReason: KpiReason;
  composite: number;
  responseTime: number | null;
  // null = non-sales (corong order tak relevan untuk admin/support/internal).
  outcome: Outcome | null;
  failureReason: string | null;
  summary: string | null;
  reasons: Record<KpiDim, KpiReason>;
  rubricSources: { n: number; source: string }[];
  promptVersion: number | null;
  segment: SegmentInfo | null;
  correctedBy: string | null;
  correctedAt: string | null;
  ai: AiSnapshot | null; // snapshot nilai AI asli saat dikoreksi manusia (ground truth eval)
}

const clamp = (n: unknown) => Math.max(0, Math.min(5, Number(n) || 0));
const numOrNull = (n: unknown): number | null => (Number.isFinite(Number(n)) ? Number(n) : null);
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v.length ? v : null);

export function normalizeOutcome(v: unknown): Outcome {
  const s = String(v ?? "").toLowerCase().trim();
  return (OUTCOMES as readonly string[]).includes(s) ? (s as Outcome) : "unknown";
}
export function normalizeFailure(v: unknown): string | null {
  const s = String(v ?? "").toLowerCase().trim();
  if (!s || s === "null" || s === "none") return null;
  return (FAILURE_REASONS as readonly string[]).includes(s) ? s : "other";
}

function readReasons(v: unknown): Record<KpiDim, KpiReason> {
  const src = (v ?? {}) as Record<string, unknown>;
  const out = {} as Record<KpiDim, KpiReason>;
  for (const d of KPI_DIMS) {
    const r = (src[d] ?? {}) as { why?: unknown; cites?: unknown };
    out[d] = {
      why: strOrNull(r.why),
      cites: Array.isArray(r.cites) ? r.cites.map((n) => Number(n)).filter(Number.isFinite) : [],
    };
  }
  return out;
}

// Alasan product_knowledge disimpan di reasons.product_knowledge (di luar KPI_DIMS).
function readPkReason(v: unknown): KpiReason {
  const src = (v ?? {}) as Record<string, unknown>;
  const r = (src.product_knowledge ?? {}) as { why?: unknown; cites?: unknown };
  return {
    why: strOrNull(r.why),
    cites: Array.isArray(r.cites) ? r.cites.map((n) => Number(n)).filter(Number.isFinite) : [],
  };
}

function readAi(v: unknown): AiSnapshot | null {
  if (!v || typeof v !== "object") return null;
  const a = v as Record<string, unknown>;
  return {
    helpfulness: clamp(a.helpfulness),
    clarity: clamp(a.clarity),
    politeness: clamp(a.politeness),
    resolution: clamp(a.resolution),
    composite: clamp(a.composite),
    outcome: normalizeOutcome(a.outcome),
  };
}

function readSegment(v: unknown): SegmentInfo | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Record<string, unknown>;
  const scored = Number(s.scored) || 0;
  const total = Number(s.total) || 0;
  if (!total) return null;
  return { scored, total, partial: Boolean(s.partial) };
}

/** Baca blob `scores` mentah (Json) → bentuk ber-tipe & ternormalisasi. Toleran. */
export function readStoredScore(json: unknown): ParsedScore {
  const s = (json ?? {}) as Record<string, unknown>;
  return {
    helpfulness: clamp(s.helpfulness),
    clarity: clamp(s.clarity),
    politeness: clamp(s.politeness),
    resolution: clamp(s.resolution),
    productKnowledge: typeof s.productKnowledge === "number" ? clamp(s.productKnowledge) : null,
    productKnowledgeReason: readPkReason(s.reasons),
    composite: clamp(s.composite),
    responseTime: numOrNull(s.responseTime),
    // Absent (non-sales) → null; jangan paksa "unknown".
    outcome: s.outcome == null || s.outcome === "" ? null : normalizeOutcome(s.outcome),
    failureReason: typeof s.failureReason === "string" ? s.failureReason : null,
    summary: strOrNull(s.summary),
    reasons: readReasons(s.reasons),
    rubricSources: Array.isArray(s.rubricSources)
      ? (s.rubricSources as { n: number; source: string }[])
      : [],
    promptVersion: numOrNull(s.promptVersion),
    segment: readSegment(s.segment),
    correctedBy: strOrNull(s.correctedBy),
    correctedAt: strOrNull(s.correctedAt),
    ai: readAi(s.ai),
  };
}

/** Apakah skor ini hasil koreksi manusia (ground truth) — jangan ditimpa re-score. */
export function isCorrected(json: unknown): boolean {
  return Boolean((json as { correctedBy?: unknown } | null)?.correctedBy);
}

/** Label KPI yang "bermasalah" (0 < nilai < 3) untuk badge daftar. */
export function kpiFlags(p: ParsedScore): string[] {
  const flags: string[] = [];
  for (const d of KPI_DIMS) {
    const v = p[d];
    if (v > 0 && v < 3) flags.push(KPI_LABEL[d]);
  }
  return flags;
}
