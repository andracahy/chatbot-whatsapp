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
  // Opsional: koreksi teks alasan per-KPI (key→why) + ringkasan.
  reasons: z.record(z.string(), z.string().max(2000)).optional(),
  summary: z.string().max(2000).optional(),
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
  const { helpfulness, clarity, politeness, resolution, reasons: reasonEdits, summary: summaryEdit } = parsed.data;
  const composite = Math.round(((helpfulness + clarity + politeness + resolution) / 4) * 10) / 10;

  // Gabung koreksi alasan per-KPI ke reasons existing (pertahankan `cites`).
  const curReasons = (cur.reasons ?? {}) as Record<string, { why?: string; cites?: number[] }>;
  const mergedReasons = { ...curReasons };
  if (reasonEdits) {
    for (const [k, why] of Object.entries(reasonEdits)) {
      mergedReasons[k] = { ...(curReasons[k] ?? {}), why };
    }
  }
  const nextSummary = summaryEdit !== undefined ? summaryEdit : (cur.summary as string | undefined);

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
    reasons: mergedReasons,
    summary: nextSummary,
    ai: aiSnapshot,
    correctedBy: admin.username,
    correctedAt: new Date().toISOString(),
  };

  await prisma.transcriptScore.update({
    where: { conversationId },
    // `reasoning` (kolom) mirror dari summary → ikut diperbarui agar konsisten.
    data: {
      scores: next as unknown as Prisma.InputJsonObject,
      ...(summaryEdit !== undefined ? { reasoning: summaryEdit } : {}),
    },
  });
  return NextResponse.json({ ok: true, scores: next });
}
