import pino from "pino";
import type { RealtimeEmitter } from "@/lib/realtime";
import { businessHoursBetween } from "@/lib/ai/working-hours";
import {
  getPendingSnapshot,
  getSlaThresholds,
  getBotWorkingHours,
  markEmitted,
  evictStale,
} from "@/lib/sla/tracker";
import { sweepDeadAir } from "@/lib/sla/dead-air";
import { buildDailySnapshots } from "@/lib/sla/snapshot";
import { runInsightDetection } from "@/lib/insights/detector";

// Loop monitor SLA: pancarkan alert warning/breach realtime + jadwalkan
// dead-air sweep & snapshot harian. Satu interval di custom server.

const INTERVAL_MS = Number(process.env.SLA_MONITOR_INTERVAL_MS) || 30_000;
const DEAD_AIR_EVERY_MS = 15 * 60_000;
// Jeda sweep dead-air PERTAMA setelah boot (interval rutin tetap 15 mnt).
const DEAD_AIR_BOOT_DELAY_MS = Number(process.env.SLA_DEAD_AIR_BOOT_DELAY_MS) || 60_000; // 1 mnt

const logger = pino({ level: "error" });
const g = globalThis as unknown as { slaMonitor?: NodeJS.Timeout };

let lastDeadAirAt = 0;
let lastSnapshotDay = "";

function todayWIB(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

async function tick(emitter: RealtimeEmitter): Promise<void> {
  try {
    const { warningMs, breachMs } = await getSlaThresholds();
    const now = new Date();

    for (const p of getPendingSnapshot()) {
      const wh = { workingHours: await getBotWorkingHours(p.botId) };
      const elapsed = businessHoursBetween(wh as never, p.inboundAt, now);

      if (elapsed > breachMs && !p.emittedBreach) {
        emitter.emitSlaAlert({
          tier: "breach",
          conversationId: p.conversationId,
          botId: p.botId,
        });
        markEmitted(p.conversationId, "breach");
      } else if (elapsed > warningMs && !p.emittedWarning) {
        emitter.emitSlaAlert({
          tier: "warning",
          conversationId: p.conversationId,
          botId: p.botId,
        });
        markEmitted(p.conversationId, "warning");
      }
    }

    evictStale();

    // Dead-air sweep tiap ~15 mnt.
    if (Date.now() - lastDeadAirAt > DEAD_AIR_EVERY_MS) {
      lastDeadAirAt = Date.now();
      void sweepDeadAir();
    }

    // Snapshot harian saat ganti hari (WIB) — snapshot untuk hari kemarin,
    // lalu jalankan deteksi insight (L5) sekali per hari.
    const day = todayWIB();
    if (lastSnapshotDay && lastSnapshotDay !== day) {
      void buildDailySnapshots(new Date(Date.now() - 86_400_000)).then(() =>
        runInsightDetection(),
      );
    }
    lastSnapshotDay = day;
  } catch (err) {
    logger.error({ err }, "sla monitor tick gagal");
  }
}

export function startSlaMonitor(emitter: RealtimeEmitter): void {
  if (g.slaMonitor) return; // idempoten
  lastSnapshotDay = todayWIB();
  // Tunda sweep dead-air pertama ~1 mnt setelah boot (sebelumnya 15 mnt): cukup
  // beri jeda bot reconnect & sync riwayat agar chat yang dibalas saat down tak
  // ke-flag palsu, tapi SLA cepat aktif lagi pasca-restart. Mundurkan penanda
  // agar syarat sweep (`> DEAD_AIR_EVERY_MS`) terpenuhi setelah boot-delay.
  lastDeadAirAt = Date.now() - DEAD_AIR_EVERY_MS + DEAD_AIR_BOOT_DELAY_MS;
  g.slaMonitor = setInterval(() => void tick(emitter), INTERVAL_MS);
  // Jangan blok graceful shutdown.
  g.slaMonitor.unref?.();
}
