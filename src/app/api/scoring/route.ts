import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, botFilterFor, botIdFilterFor } from "@/lib/session";
import { scoreConversation } from "@/lib/scoring/scorer";
import { readStoredScore } from "@/lib/scoring/schema";
import { logAiAction } from "@/lib/ai/tools";

// GET: daftar skor terbaru + agregat composite per bot (leaderboard ringkas).
export async function GET() {
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const botFilter = botFilterFor(user);

  const scores = await prisma.transcriptScore.findMany({
    where: { status: "SCORED", ...(botFilter ? { botId: botFilter.id } : {}) },
    orderBy: { scoredAt: "desc" },
    take: 100,
  });

  // Agregat composite per bot.
  const byBot = new Map<string, { sum: number; n: number }>();
  for (const s of scores) {
    const composite = readStoredScore(s.scores).composite;
    const agg = byBot.get(s.botId) ?? { sum: 0, n: 0 };
    agg.sum += composite;
    agg.n += 1;
    byBot.set(s.botId, agg);
  }
  const leaderboard = [...byBot.entries()]
    .map(([botId, a]) => ({
      botId,
      avgComposite: Math.round((a.sum / a.n) * 10) / 10,
      count: a.n,
    }))
    .sort((x, y) => y.avgComposite - x.avgComposite);

  return NextResponse.json({ scores, leaderboard });
}

const postSchema = z.object({ conversationId: z.string().min(1) });

// POST: skor satu percakapan sekarang (sinkron, untuk preview).
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }

  // RBAC: operator hanya boleh menilai percakapan bot yang diizinkan.
  const filter = botIdFilterFor(user);
  if (filter) {
    const conv = await prisma.conversation.findUnique({
      where: { id: parsed.data.conversationId },
      select: { botId: true },
    });
    if (!conv) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
    if (!filter.in.includes(conv.botId)) return forbidden();
  }

  const result = await scoreConversation(parsed.data.conversationId);
  if (!result) {
    return NextResponse.json(
      { error: "Gagal menilai (percakapan terlalu pendek / AI error)" },
      { status: 422 },
    );
  }
  await logAiAction({
    action: "score",
    actorType: "USER",
    actorId: user.id,
    subjectId: parsed.data.conversationId,
  });
  return NextResponse.json({ score: result });
}
