import pino from "pino";
import { backfillUnscored } from "@/lib/scoring/scorer";
import { runInsightDetection } from "@/lib/insights/detector";
import { logAiAction } from "@/lib/ai/tools";

// Penjadwal in-process (custom server): skor percakapan baru yang belum dinilai +
// jalankan deteksi insight berkala. Tak butuh cron eksternal. Endpoint dual-auth
// (/api/scoring/cron, /api/insights/run) tetap ada untuk pemicu manual/eksternal.

const logger = pino({ level: "error" });
const g = globalThis as unknown as { bgJobs?: NodeJS.Timeout };

const EVERY_MS = Number(process.env.SCORING_EVERY_MS) || 6 * 3_600_000; // default 6 jam
const BACKFILL_LIMIT = Number(process.env.SCORING_BATCH_LIMIT) || 100;

async function run(): Promise<void> {
  try {
    const scored = await backfillUnscored(30, BACKFILL_LIMIT);
    await logAiAction({ action: "score.batch", actorType: "SYSTEM", meta: { scored } });
    await runInsightDetection();
  } catch (err) {
    logger.error({ err }, "background jobs gagal");
  }
}

export function startBackgroundJobs(): void {
  if (g.bgJobs) return; // idempoten
  setTimeout(() => void run(), 30_000); // sekali, sesaat setelah boot
  g.bgJobs = setInterval(() => void run(), EVERY_MS);
  g.bgJobs.unref?.();
}
