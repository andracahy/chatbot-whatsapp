import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAdminUser, forbidden } from "@/lib/session";
import { readStoredScore, type ParsedScore, type AiSnapshot } from "@/lib/scoring/schema";

const DIMS = ["helpfulness", "clarity", "politeness", "resolution", "composite"] as const;

// Ukur kualitas skor AI memakai koreksi manusia sebagai acuan (ground truth yang
// terkumpul dari fitur "Koreksi"). MAE = rata-rata selisih |AI − manusia| per KPI;
// bias = rata-rata (AI − manusia). Makin kecil MAE makin akurat AI.
export async function GET() {
  if (!(await getAdminUser())) return forbidden();

  const rows = await prisma.transcriptScore.findMany({
    select: { scores: true },
    orderBy: { scoredAt: "desc" },
    take: 1000,
  });

  // Hanya yang sudah dikoreksi (punya snapshot AI asli) = pasangan (AI, manusia).
  const pairs = rows
    .map((r) => readStoredScore(r.scores))
    .filter((p): p is ParsedScore & { ai: AiSnapshot } => p.ai != null && Boolean(p.correctedBy));

  const perDim: Record<string, { mae: number; bias: number }> = {};
  for (const d of DIMS) {
    const diffs = pairs.map((p) => p.ai[d] - p[d]);
    const n = diffs.length;
    perDim[d] = {
      mae: n ? Math.round((diffs.reduce((x, v) => x + Math.abs(v), 0) / n) * 100) / 100 : 0,
      bias: n ? Math.round((diffs.reduce((x, v) => x + v, 0) / n) * 100) / 100 : 0,
    };
  }

  // Kesesuaian outcome (AI vs koreksi).
  let outMatch = 0;
  for (const p of pairs) if (p.outcome === p.ai.outcome) outMatch++;

  return NextResponse.json({
    sampleSize: pairs.length,
    perDim,
    compositeMae: perDim.composite.mae,
    outcomeAgreement: pairs.length ? Math.round((outMatch / pairs.length) * 100) : null,
  });
}
