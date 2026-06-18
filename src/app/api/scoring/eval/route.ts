import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAdminUser, forbidden } from "@/lib/session";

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

  const corrected = rows
    .map((r) => r.scores as Record<string, unknown>)
    .filter((s) => s.ai && typeof s.ai === "object");

  const perDim: Record<string, { mae: number; bias: number }> = {};
  for (const d of DIMS) {
    const diffs: number[] = [];
    for (const s of corrected) {
      const human = Number(s[d]);
      const ai = Number((s.ai as Record<string, unknown>)[d]);
      if (Number.isFinite(human) && Number.isFinite(ai)) diffs.push(ai - human);
    }
    const n = diffs.length;
    perDim[d] = {
      mae: n ? Math.round((diffs.reduce((x, v) => x + Math.abs(v), 0) / n) * 100) / 100 : 0,
      bias: n ? Math.round((diffs.reduce((x, v) => x + v, 0) / n) * 100) / 100 : 0,
    };
  }

  // Kesesuaian outcome (AI vs koreksi) — hanya bila keduanya ada.
  let outMatch = 0;
  let outTotal = 0;
  for (const s of corrected) {
    const ai = (s.ai as Record<string, unknown>).outcome;
    if (typeof s.outcome === "string" && typeof ai === "string") {
      outTotal++;
      if (s.outcome === ai) outMatch++;
    }
  }

  return NextResponse.json({
    sampleSize: corrected.length,
    perDim,
    compositeMae: perDim.composite.mae,
    outcomeAgreement: outTotal ? Math.round((outMatch / outTotal) * 100) : null,
  });
}
