import pino from "pino";
import { prisma } from "@/lib/db";
import { getAiService } from "@/lib/ai/ai-service";
import { resolveAiConfig } from "@/lib/ai/config";
import { readStoredScore } from "@/lib/scoring/schema";

// L5 — deteksi proaktif. Keputusan DETERMINISTIK (statistik sederhana); AI hanya
// menarasikan 1 kalimat. Hasil disimpan sebagai Insight (OPEN) + dedup 24 jam.

const logger = pino({ level: "error" });
const SCORE_DROP_MIN = 0.8; // lantai absolut (skala 0..5)
const COMPLIANCE_DROP_MIN = 15; // lantai absolut (poin %)
const Z = 1.5; // ambang z-score (penurunan dianggap nyata vs variasi normal)
const DAY = 86_400_000;

const avg = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const stddev = (a: number[]) => {
  if (a.length < 2) return 0;
  const m = avg(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1));
};
// Penurunan dianggap nyata bila ≥ lantai absolut DAN (variasi kecil ATAU ≥ Z·stdev).
function isRealDrop(base: number[], recent: number[], floor: number): boolean {
  const drop = avg(base) - avg(recent);
  if (drop < floor) return false;
  const sd = stddev(base);
  return sd <= 0.01 || drop >= Z * sd;
}

async function alreadyOpen(botId: string | null, kind: string): Promise<boolean> {
  const since = new Date(Date.now() - DAY);
  const n = await prisma.insight.count({
    where: { botId, kind, state: "OPEN", createdAt: { gte: since } },
  });
  return n > 0;
}

// Narasi opsional: hanya bila AI aktif (config default env). Tak memutuskan apa pun.
async function narrate(title: string, detail: string): Promise<string | null> {
  try {
    const cfg = resolveAiConfig(null);
    if (!cfg.enabled) return null;
    const r = await getAiService().generateStructured<{ narrative?: string }>({
      config: cfg,
      instruction:
        'Ringkas temuan berikut menjadi SATU kalimat untuk supervisor CS (Bahasa Indonesia, tanpa angka berlebih). JSON: {"narrative":"..."}',
      incomingText: `${title}. ${detail}`,
    });
    return r?.narrative?.trim() || null;
  } catch {
    return null;
  }
}

export async function runInsightDetection(): Promise<number> {
  try {
    const now = Date.now();
    const since30 = new Date(now - 30 * DAY);
    const recentCut = now - 7 * DAY;

    const [scores, snaps, bots] = await Promise.all([
      prisma.transcriptScore.findMany({
        where: { scoredAt: { gte: since30 }, status: "SCORED" },
        select: { botId: true, scoredAt: true, scores: true },
      }),
      prisma.botPerformanceSnapshot.findMany({
        where: { date: { gte: since30 } },
        select: { botId: true, date: true, compliancePct: true },
      }),
      prisma.bot.findMany({ select: { id: true, name: true } }),
    ]);
    const nameOf = new Map(bots.map((b) => [b.id, b.name]));
    let created = 0;

    // 1) Penurunan nilai kualitas per bot (7 hari vs 8–30 hari).
    const byBotScore = new Map<string, { recent: number[]; base: number[] }>();
    for (const s of scores) {
      const v = readStoredScore(s.scores).composite;
      const g = byBotScore.get(s.botId) ?? { recent: [], base: [] };
      if (s.scoredAt.getTime() >= recentCut) g.recent.push(v);
      else g.base.push(v);
      byBotScore.set(s.botId, g);
    }
    for (const [botId, g] of byBotScore) {
      if (g.base.length < 5 || g.recent.length < 3) continue;
      const drop = avg(g.base) - avg(g.recent);
      if (!isRealDrop(g.base, g.recent, SCORE_DROP_MIN)) continue;
      if (await alreadyOpen(botId, "score_drop")) continue;
      const title = `Nilai kualitas turun: ${nameOf.get(botId) ?? botId.slice(0, 8)}`;
      const detail = `Rata-rata ${avg(g.recent).toFixed(1)}/5 (7 hari) vs ${avg(g.base).toFixed(1)}/5 sebelumnya.`;
      await prisma.insight.create({
        data: {
          botId,
          kind: "score_drop",
          severity: drop >= 1.5 ? "CRIT" : "WARN",
          title,
          detail,
          metric: "composite",
          value: Math.round(avg(g.recent) * 10) / 10,
          baseline: Math.round(avg(g.base) * 10) / 10,
          narrative: await narrate(title, detail),
        },
      });
      created++;
    }

    // 2) Penurunan kepatuhan SLA per bot (7 hari vs 8–30 hari) dari snapshot.
    const byBotComp = new Map<string, { recent: number[]; base: number[] }>();
    for (const s of snaps) {
      const g = byBotComp.get(s.botId) ?? { recent: [], base: [] };
      if (s.date.getTime() >= recentCut) g.recent.push(s.compliancePct);
      else g.base.push(s.compliancePct);
      byBotComp.set(s.botId, g);
    }
    for (const [botId, g] of byBotComp) {
      if (g.base.length < 3 || g.recent.length < 2) continue;
      const drop = avg(g.base) - avg(g.recent);
      if (!isRealDrop(g.base, g.recent, COMPLIANCE_DROP_MIN)) continue;
      if (await alreadyOpen(botId, "compliance_drop")) continue;
      const title = `Kepatuhan SLA turun: ${nameOf.get(botId) ?? botId.slice(0, 8)}`;
      const detail = `Kepatuhan ${Math.round(avg(g.recent))}% (7 hari) vs ${Math.round(avg(g.base))}% sebelumnya.`;
      await prisma.insight.create({
        data: {
          botId,
          kind: "compliance_drop",
          severity: drop >= 30 ? "CRIT" : "WARN",
          title,
          detail,
          metric: "compliance",
          value: Math.round(avg(g.recent)),
          baseline: Math.round(avg(g.base)),
          narrative: await narrate(title, detail),
        },
      });
      created++;
    }

    return created;
  } catch (err) {
    logger.error({ err }, "deteksi insight gagal");
    return 0;
  }
}
