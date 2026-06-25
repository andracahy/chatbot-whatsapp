import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, getAdminUser, unauthorized, forbidden, botIdFilterFor } from "@/lib/session";
import { toConversationView } from "@/lib/types";
import { selectSegmentTurns } from "@/lib/scoring/turns";
import { logAiAction } from "@/lib/ai/tools";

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

// Hapus skor sebuah percakapan (admin). Setelah dihapus, percakapan kembali
// "belum dinilai" dan bisa di-skor ulang. Berguna membuang skor gagal/0.
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  const admin = await getAdminUser();
  if (!admin) return forbidden();
  const { conversationId } = await params;

  const existing = await prisma.transcriptScore.findUnique({
    where: { conversationId },
    select: { conversationId: true },
  });
  if (!existing) return NextResponse.json({ error: "Skor tidak ditemukan" }, { status: 404 });

  await prisma.transcriptScore.delete({ where: { conversationId } });
  await logAiAction({ action: "score.delete", actorType: "USER", actorId: admin.id, subjectId: conversationId });
  return NextResponse.json({ ok: true });
}
