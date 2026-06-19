import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized, botFilterFor } from "@/lib/session";
import { dailySeries } from "@/lib/scoring/trends";
import { readStoredScore } from "@/lib/scoring/schema";
import { resolveRange } from "@/lib/perf-range";

const ATTENTION_BELOW = 3.3;
const avg = (arr: number[]) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0; // composite < ini → "perlu perhatian"

// Peringkat bot: rata-rata composite + median waktu balas + tren harian.
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const { since, until, days } = resolveRange(new URL(req.url), { defaultDays: 30, maxDays: 90 });
  const botFilter = botFilterFor(user);

  const [scores, metrics, bots] = await Promise.all([
    prisma.transcriptScore.findMany({
      where: { scoredAt: { gte: since, lte: until }, status: "SCORED", ...(botFilter ? { botId: botFilter.id } : {}) },
      select: { botId: true, scores: true, scoredAt: true },
    }),
    prisma.responseMetric.findMany({
      where: { createdAt: { gte: since, lte: until }, ...(botFilter ? { botId: botFilter.id } : {}) },
      select: { botId: true, businessHoursMs: true },
    }),
    prisma.bot.findMany({ select: { id: true, name: true, role: true } }),
  ]);

  const nameOf = new Map(bots.map((b) => [b.id, b.name]));
  const roleOf = new Map(bots.map((b) => [b.id, b.role]));

  // Agregat composite + kumpulan skor per bot (untuk tren).
  const agg = new Map<string, { sum: number; n: number; rows: typeof scores }>();
  for (const s of scores) {
    const composite = readStoredScore(s.scores).composite;
    const a = agg.get(s.botId) ?? { sum: 0, n: 0, rows: [] };
    a.sum += composite;
    a.n += 1;
    a.rows.push(s);
    agg.set(s.botId, a);
  }

  // Median waktu balas (jam-kerja) per bot + maks volume untuk normalisasi bar.
  const rtByBot = new Map<string, number[]>();
  for (const m of metrics) {
    const arr = rtByBot.get(m.botId) ?? [];
    arr.push(m.businessHoursMs);
    rtByBot.set(m.botId, arr);
  }
  const maxCount = Math.max(1, ...[...agg.values()].map((a) => a.n));

  const leaderboard = [...agg.entries()]
    .map(([botId, a]) => ({
      botId,
      botName: nameOf.get(botId) ?? botId.slice(0, 8),
      role: roleOf.get(botId) ?? null,
      avgComposite: Math.round((a.sum / a.n) * 10) / 10,
      count: a.n,
      countMax: maxCount,
      avgResponseMs: avg(rtByBot.get(botId) ?? []),
      trend: dailySeries(a.rows, days, "composite", until.getTime()),
      needsAttention: a.sum / a.n < ATTENTION_BELOW,
    }))
    .sort((x, y) => y.avgComposite - x.avgComposite);

  // KPI tim.
  const allComposite = scores.map((s) => readStoredScore(s.scores).composite);
  const kpis = {
    teamComposite: allComposite.length
      ? Math.round((allComposite.reduce((a, b) => a + b, 0) / allComposite.length) * 10) / 10
      : 0,
    conversationsScored: scores.length,
    avgResponseMs: avg(metrics.map((m) => m.businessHoursMs)),
    botsNeedingAttention: leaderboard.filter((b) => b.needsAttention).length,
  };

  return NextResponse.json({ leaderboard, kpis, windowDays: days });
}
