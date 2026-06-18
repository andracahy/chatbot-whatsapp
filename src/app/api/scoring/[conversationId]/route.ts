import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSessionUser, getAdminUser, unauthorized, forbidden } from "@/lib/session";

const patchSchema = z.object({
  helpfulness: z.number().min(0).max(5),
  clarity: z.number().min(0).max(5),
  politeness: z.number().min(0).max(5),
  resolution: z.number().min(0).max(5),
});

// L1 human-in-the-loop: koreksi skor AI (admin). Nilai AI asli disimpan di
// `scores.ai`; `scores` diisi nilai koreksi → agregasi (Leaderboard/Agen) otomatis
// pakai nilai terkoreksi karena membaca scores.composite. Tanpa migrasi (kolom JSON).
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  if (!(await getSessionUser())) return unauthorized();
  const admin = await getAdminUser();
  if (!admin) return forbidden();

  const { conversationId } = await params;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }

  const existing = await prisma.transcriptScore.findUnique({ where: { conversationId } });
  if (!existing) return NextResponse.json({ error: "Belum dinilai" }, { status: 404 });

  const cur = existing.scores as Record<string, unknown>;
  const { helpfulness, clarity, politeness, resolution } = parsed.data;
  const composite = Math.round(((helpfulness + clarity + politeness + resolution) / 4) * 10) / 10;

  // Simpan snapshot AI sekali (jangan timpa bila sudah pernah dikoreksi).
  const aiSnapshot =
    (cur.ai as object | undefined) ?? {
      helpfulness: cur.helpfulness,
      clarity: cur.clarity,
      politeness: cur.politeness,
      resolution: cur.resolution,
      composite: cur.composite,
      outcome: cur.outcome,
    };

  const next = {
    ...cur,
    helpfulness,
    clarity,
    politeness,
    resolution,
    composite,
    ai: aiSnapshot,
    correctedBy: admin.username,
    correctedAt: new Date().toISOString(),
  };

  await prisma.transcriptScore.update({
    where: { conversationId },
    data: { scores: next as unknown as Prisma.InputJsonObject },
  });
  return NextResponse.json({ ok: true, scores: next });
}
