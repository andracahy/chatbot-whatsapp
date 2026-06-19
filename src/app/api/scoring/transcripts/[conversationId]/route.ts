import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, botIdFilterFor } from "@/lib/session";
import { toConversationView } from "@/lib/types";
import { selectSegmentTurns } from "@/lib/scoring/turns";

// Detail transkrip ter-skor: skor kaya + metadata + turn bernomor (idx selaras
// `cites` agar UI bisa highlight). RBAC botIdFilterFor.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const { conversationId } = await params;

  const conv = await prisma.conversation.findUnique({ where: { id: conversationId } });
  if (!conv) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });

  const filter = botIdFilterFor(user);
  if (filter && !filter.in.includes(conv.botId)) return forbidden();

  const [score, rows] = await Promise.all([
    prisma.transcriptScore.findUnique({ where: { conversationId } }),
    prisma.message.findMany({
      where: { conversationId, text: { not: null } },
      orderBy: { timestamp: "asc" },
      take: 200,
      select: { direction: true, text: true, timestamp: true, metadata: true },
    }),
  ]);

  const { turns, totalText } = selectSegmentTurns(rows);

  return NextResponse.json({
    score: score
      ? {
          scores: score.scores as Record<string, unknown>,
          reasoning: score.reasoning,
          status: score.status,
          error: score.error,
          scoredAt: score.scoredAt.toISOString(),
          messageCount: score.messageCount,
        }
      : null,
    conversation: toConversationView(conv),
    turns,
    // Cakupan penilaian: berapa turn dinilai dari total pesan berteks (badge segmen).
    segment: { scored: turns.length, total: totalText, partial: turns.length < totalText },
  });
}
