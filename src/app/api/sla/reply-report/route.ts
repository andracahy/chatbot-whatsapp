import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized, botFilterFor } from "@/lib/session";
import { getSlaThresholds } from "@/lib/sla/tracker";
import { resolveRange } from "@/lib/perf-range";

// Laporan respons: per hari + per bot + 10 terlambat, dengan tier
// cepat / mulai lambat / terlambat (vs ambang SLA). ?businessHours=0 → wall-clock.
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const url = new URL(req.url);
  const { since, until } = resolveRange(url, { defaultDays: 30, maxDays: 90 });
  const businessHours = url.searchParams.get("businessHours") !== "0";
  const botId = url.searchParams.get("botId") || null;
  const botFilter = botFilterFor(user);

  // Filter per-bot (opsional) tetap hormati RBAC: hanya bila bot diizinkan.
  const botWhere =
    botId && (!botFilter || botFilter.id.in.includes(botId))
      ? botId
      : botFilter
        ? botFilter.id
        : undefined;

  const [metrics, bots, thresholds] = await Promise.all([
    prisma.responseMetric.findMany({
      where: { createdAt: { gte: since, lte: until }, ...(botWhere ? { botId: botWhere } : {}) },
      orderBy: { createdAt: "asc" },
      select: { botId: true, responseMs: true, businessHoursMs: true, createdAt: true },
    }),
    prisma.bot.findMany({ select: { id: true, name: true } }),
    getSlaThresholds(),
  ]);
  const nameOf = new Map(bots.map((b) => [b.id, b.name]));
  const val = (m: (typeof metrics)[number]) => (businessHours ? m.businessHoursMs : m.responseMs);
  // Tier dari nilai vs ambang: 0=cepat, 1=mulai lambat, 2=terlambat.
  const tierOf = (v: number) => (v > thresholds.breachMs ? 2 : v > thresholds.warningMs ? 1 : 0);

  interface Bucket {
    vals: number[];
    fast: number;
    warning: number;
    breach: number;
  }
  const newBucket = (): Bucket => ({ vals: [], fast: 0, warning: 0, breach: 0 });
  const add = (b: Bucket, v: number) => {
    b.vals.push(v);
    const t = tierOf(v);
    if (t === 2) b.breach++;
    else if (t === 1) b.warning++;
    else b.fast++;
  };

  const daily = new Map<string, Bucket>();
  const byBot = new Map<string, Bucket>();
  const totals = newBucket();
  for (const m of metrics) {
    const v = val(m);
    const day = m.createdAt.toISOString().slice(0, 10);
    add((daily.get(day) ?? daily.set(day, newBucket()).get(day)!), v);
    add((byBot.get(m.botId) ?? byBot.set(m.botId, newBucket()).get(m.botId)!), v);
    add(totals, v);
  }

  const avg = (a: number[]) => (a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length) : 0);
  const row = (b: Bucket) => ({
    count: b.vals.length,
    fast: b.fast,
    warning: b.warning,
    breach: b.breach,
    avgMs: avg(b.vals),
  });
  const total = totals.vals.length;

  return NextResponse.json({
    businessHours,
    thresholds,
    summary: {
      total,
      fast: totals.fast,
      warning: totals.warning,
      breach: totals.breach,
      compliancePct: total ? Math.round(((total - totals.breach) / total) * 100) : 100,
    },
    daily: [...daily.entries()].map(([date, b]) => ({ date, ...row(b) })),
    byBot: [...byBot.entries()].map(([id, b]) => ({
      botId: id,
      botName: nameOf.get(id) ?? id.slice(0, 8),
      ...row(b),
    })),
    slowest: [...metrics]
      .sort((a, b) => val(b) - val(a))
      .slice(0, 10)
      .map((m) => ({
        botId: m.botId,
        botName: nameOf.get(m.botId) ?? m.botId.slice(0, 8),
        ms: val(m),
        at: m.createdAt.toISOString(),
      })),
  });
}
