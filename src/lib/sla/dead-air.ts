import pino from "pino";
import { prisma } from "@/lib/db";
import { businessHoursBetween, isWithinWorkingHoursAt } from "@/lib/ai/working-hours";

// Dead-air: percakapan ditinggal tanpa balasan (customer kirim terakhir, lewat
// ambang jam-kerja). Hanya untuk percakapan human-handled (AI-off / takeover).

const THRESHOLD_MS = Number(process.env.DEAD_AIR_THRESHOLD_MS) || 86_400_000; // 24 jam BH

const logger = pino({ level: "error" });

export interface SweepResult {
  scanned: number;
  detected: number;
  resolved: number;
}

function humanHandled(
  bot: { aiConfig: { enabled: boolean } | null },
  takenOver: boolean,
): boolean {
  if (takenOver) return true;
  return !(bot.aiConfig?.enabled ?? false);
}

export async function sweepDeadAir(opts?: { force?: boolean }): Promise<SweepResult> {
  const result: SweepResult = { scanned: 0, detected: 0, resolved: 0 };
  try {
    const bots = await prisma.bot.findMany({
      select: { id: true, workingHours: true, aiConfig: { select: { enabled: true } } },
    });
    const botMap = new Map(bots.map((b) => [b.id, b]));

    // Pre-filter konservatif (wall-clock setengah ambang).
    const preCut = new Date(Date.now() - THRESHOLD_MS * 0.5);
    const convs = await prisma.conversation.findMany({
      where: { type: "DIRECT", lastMessageAt: { lt: preCut } },
      orderBy: { lastMessageAt: "desc" },
      take: 200,
      select: {
        id: true,
        botId: true,
        remoteJid: true,
        lastMessageAt: true,
        takenOver: true,
      },
    });

    const now = new Date();
    for (const c of convs) {
      const bot = botMap.get(c.botId);
      if (!bot || !humanHandled(bot, c.takenOver)) continue;
      const whBot = { workingHours: bot.workingHours };
      // Di luar jam kerja & tidak force → jangan flag (adil).
      if (!opts?.force && !isWithinWorkingHoursAt(whBot as never, now)) continue;
      result.scanned++;

      // Konfirmasi pesan terakhir INBOUND.
      const last = await prisma.message.findFirst({
        where: { conversationId: c.id },
        orderBy: { timestamp: "desc" },
        select: { direction: true, fromMe: true, timestamp: true },
      });
      if (!last || last.fromMe || last.direction !== "INBOUND") continue;

      const elapsed = businessHoursBetween(whBot as never, last.timestamp, now);
      if (elapsed < THRESHOLD_MS) continue;

      const created = await prisma.deadAirIncident
        .upsert({
          where: {
            conversationId_lastInboundAt: {
              conversationId: c.id,
              lastInboundAt: last.timestamp,
            },
          },
          create: {
            botId: c.botId,
            conversationId: c.id,
            remoteJid: c.remoteJid,
            lastInboundAt: last.timestamp,
            businessHoursElapsedMs: elapsed,
            state: "OPEN",
          },
          update: { businessHoursElapsedMs: elapsed },
        })
        .catch(() => null);
      if (created && created.detectedAt.getTime() > now.getTime() - 5000) {
        result.detected++;
      }
    }

    // Resolve: incident OPEN yang ada balasan keluar setelah detectedAt.
    const open = await prisma.deadAirIncident.findMany({
      where: { state: "OPEN" },
      select: { id: true, conversationId: true, detectedAt: true },
    });
    for (const inc of open) {
      const reply = await prisma.message.findFirst({
        where: {
          conversationId: inc.conversationId,
          fromMe: true,
          timestamp: { gt: inc.detectedAt },
        },
        select: { id: true },
      });
      if (reply) {
        await prisma.deadAirIncident
          .update({ where: { id: inc.id }, data: { state: "RESOLVED", resolvedAt: new Date() } })
          .catch(() => undefined);
        result.resolved++;
      }
    }
  } catch (err) {
    logger.error({ err }, "gagal sweep dead-air");
  }
  return result;
}
