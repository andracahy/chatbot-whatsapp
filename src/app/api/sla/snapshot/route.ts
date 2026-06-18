import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized, botFilterFor } from "@/lib/session";
import { resolveRange } from "@/lib/perf-range";

// Daftar snapshot performa harian per bot (tren historis).
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const { since, until } = resolveRange(new URL(req.url), { defaultDays: 30, maxDays: 90 });
  const botFilter = botFilterFor(user);

  const [rows, bots] = await Promise.all([
    prisma.botPerformanceSnapshot.findMany({
      where: { date: { gte: since, lte: until }, ...(botFilter ? { botId: botFilter.id } : {}) },
      orderBy: { date: "desc" },
      take: 500,
    }),
    prisma.bot.findMany({ select: { id: true, name: true } }),
  ]);
  const nameOf = new Map(bots.map((b) => [b.id, b.name]));
  const snapshots = rows.map((s) => ({ ...s, botName: nameOf.get(s.botId) ?? s.botId.slice(0, 8) }));
  return NextResponse.json({ snapshots });
}
