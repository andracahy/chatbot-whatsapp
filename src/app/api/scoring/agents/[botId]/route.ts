import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  getSessionUser,
  unauthorized,
  forbidden,
  botIdFilterFor,
} from "@/lib/session";
import { percentile, distribution, BUCKET_LOWER_SEC } from "@/lib/sla/percentile";
import { getSlaThresholds } from "@/lib/sla/tracker";
import { dailySeries } from "@/lib/scoring/trends";
import { readStoredScore } from "@/lib/scoring/schema";
import { resolveRange } from "@/lib/perf-range";

const KPI_KEYS = ["composite", "helpfulness", "clarity", "politeness", "resolution"] as const;

// Drill-down satu bot: rata-rata KPI + tren harian + distribusi waktu balas +
// skor terbaru.
export async function GET(
  req: Request,
  { params }: { params: Promise<{ botId: string }> },
) {
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const { botId } = await params;

  const filter = botIdFilterFor(user);
  if (filter && !filter.in.includes(botId)) return forbidden();

  const { since, until, days } = resolveRange(new URL(req.url), { defaultDays: 30, maxDays: 90 });

  const [bot, scores, metrics, thresholds] = await Promise.all([
    prisma.bot.findUnique({ where: { id: botId }, select: { id: true, name: true, role: true } }),
    prisma.transcriptScore.findMany({
      where: { botId, scoredAt: { gte: since, lte: until }, status: "SCORED" },
      orderBy: { scoredAt: "desc" },
      take: 200,
    }),
    prisma.responseMetric.findMany({
      where: { botId, createdAt: { gte: since, lte: until } },
      select: { responseMs: true, businessHoursMs: true, breached: true },
    }),
    getSlaThresholds(),
  ]);
  if (!bot) return NextResponse.json({ error: "Bot tidak ditemukan" }, { status: 404 });

  // Rata-rata + tren harian per KPI.
  const kpi: Record<string, number> = {};
  const kpiTrend: Record<string, number[]> = {};
  for (const k of KPI_KEYS) {
    const vals = scores.map((s) => readStoredScore(s.scores)[k]);
    kpi[k] = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : 0;
    kpiTrend[k] = dailySeries(scores, days, k, until.getTime());
  }

  // Waktu balas (jam-kerja) — distribusi + persentil.
  const bh = metrics.map((m) => m.businessHoursMs);
  const total = metrics.length;
  const breachMs = thresholds.breachMs;
  const bins = distribution(bh).map((b, i) => ({
    ...b,
    pastSla: BUCKET_LOWER_SEC[i] * 1000 >= breachMs,
  }));
  const rtDistribution = {
    bins,
    medianMs: percentile(bh, 50),
    p90Ms: percentile(bh, 90),
    slowestMs: bh.length ? Math.max(...bh) : 0,
    pastSlaCount: metrics.filter((m) => m.breached).length,
    total,
  };

  const avgMs = total ? Math.round(metrics.reduce((s, m) => s + m.responseMs, 0) / total) : 0;

  return NextResponse.json({
    bot,
    kpi,
    kpiTrend,
    responseTime: { count: total, avgMs, breaches: rtDistribution.pastSlaCount },
    rtDistribution,
    recent: scores.slice(0, 20),
  });
}
