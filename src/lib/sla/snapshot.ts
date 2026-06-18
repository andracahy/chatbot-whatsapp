import pino from "pino";
import { prisma } from "@/lib/db";
import { percentile } from "@/lib/sla/percentile";

// Rollup harian per bot dari ResponseMetric → BotPerformanceSnapshot.
// Pakai businessHoursMs sebagai dasar metrik (konsisten dengan compliance).

const logger = pino({ level: "error" });
const TZ_OFFSET = "+07:00"; // WIB

/** Awal hari (WIB) untuk sebuah Date. */
function startOfDayWIB(d: Date): Date {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
  return new Date(`${ymd}T00:00:00${TZ_OFFSET}`);
}

export async function buildDailySnapshots(date?: Date): Promise<number> {
  try {
    const dayStart = startOfDayWIB(date ?? new Date());
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);

    const metrics = await prisma.responseMetric.findMany({
      where: { createdAt: { gte: dayStart, lt: dayEnd } },
      select: { botId: true, businessHoursMs: true, breached: true },
    });
    if (metrics.length === 0) return 0;

    const byBot = new Map<string, { vals: number[]; breaches: number }>();
    for (const m of metrics) {
      const b = byBot.get(m.botId) ?? { vals: [], breaches: 0 };
      b.vals.push(m.businessHoursMs);
      if (m.breached) b.breaches++;
      byBot.set(m.botId, b);
    }

    let n = 0;
    for (const [botId, b] of byBot) {
      const count = b.vals.length;
      const compliancePct = Math.round(((count - b.breaches) / count) * 1000) / 10;
      await prisma.botPerformanceSnapshot
        .upsert({
          where: { botId_date: { botId, date: dayStart } },
          create: {
            botId,
            date: dayStart,
            metricCount: count,
            breaches: b.breaches,
            medianMs: percentile(b.vals, 50),
            p95Ms: percentile(b.vals, 95),
            compliancePct,
          },
          update: {
            metricCount: count,
            breaches: b.breaches,
            medianMs: percentile(b.vals, 50),
            p95Ms: percentile(b.vals, 95),
            compliancePct,
          },
        })
        .catch(() => undefined);
      n++;
    }
    return n;
  } catch (err) {
    logger.error({ err }, "gagal build snapshot harian");
    return 0;
  }
}
