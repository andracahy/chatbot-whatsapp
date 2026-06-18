import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized, botFilterFor } from "@/lib/session";
import { getSlaThresholds } from "@/lib/sla/tracker";
import { percentile, distribution } from "@/lib/sla/percentile";

// Ringkasan SLA: compliance, rata-rata, p50/p95, distribusi. Default pakai
// waktu jam-kerja (businessHoursMs); ?businessHours=0 untuk wall-clock.
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const url = new URL(req.url);
  const days = Math.min(90, Math.max(1, Number(url.searchParams.get("days")) || 7));
  const businessHours = url.searchParams.get("businessHours") !== "0";
  const since = new Date(Date.now() - days * 86_400_000);

  const botFilter = botFilterFor(user);
  const metrics = await prisma.responseMetric.findMany({
    where: { createdAt: { gte: since }, ...(botFilter ? { botId: botFilter.id } : {}) },
    orderBy: { createdAt: "desc" },
    take: 5000,
    select: {
      botId: true,
      responseMs: true,
      businessHoursMs: true,
      breached: true,
      createdAt: true,
    },
  });

  // Percakapan dengan aktivitas "hari ini" (tengah malam WIB → sekarang).
  const wibDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const todayStart = new Date(`${wibDate}T00:00:00+07:00`);
  const todayConversations = await prisma.conversation.count({
    where: {
      lastMessageAt: { gte: todayStart },
      ...(botFilter ? { botId: botFilter.id } : {}),
    },
  });

  const thresholds = await getSlaThresholds();
  const vals = metrics.map((m) => (businessHours ? m.businessHoursMs : m.responseMs));
  const total = metrics.length;
  const breaches = metrics.filter((m) => m.breached).length;
  const warnings = vals.filter(
    (v, i) => !metrics[i].breached && v > thresholds.warningMs,
  ).length;
  const avgMs = total === 0 ? 0 : Math.round(vals.reduce((s, v) => s + v, 0) / total);
  const compliance = total === 0 ? 100 : Math.round(((total - breaches) / total) * 100);

  return NextResponse.json({
    thresholds,
    windowDays: days,
    businessHours,
    summary: {
      total,
      breaches,
      warnings,
      fast: total - breaches - warnings,
      avgMs,
      p50: percentile(vals, 50),
      p95: percentile(vals, 95),
      compliance,
      todayConversations,
    },
    distribution: distribution(vals),
  });
}
