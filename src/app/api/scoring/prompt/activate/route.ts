import { NextResponse } from "next/server";
import { z } from "zod";
import type { BotRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getAdminUser, forbidden } from "@/lib/session";

const ROLES = ["SALES", "SUPPORT", "ADMIN", "SALES_INTERNAL"] as const;

const bodySchema = z.object({
  role: z.enum(ROLES),
  version: z.number().int().positive(),
});

// Aktifkan versi prompt tertentu (rollback). Pointer aktif (`ScoringPrompt`) diarahkan
// ke isi versi itu TANPA membuat versi baru — supaya UI menampilkan vN sbg aktif.
export async function POST(req: Request) {
  const admin = await getAdminUser();
  if (!admin) return forbidden();
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }
  const { role, version } = parsed.data;
  const target = await prisma.scoringPromptVersion.findUnique({
    where: { role_version: { role: role as BotRole, version } },
  });
  if (!target) return NextResponse.json({ error: "Versi tidak ditemukan" }, { status: 404 });

  const row = await prisma.scoringPrompt.upsert({
    where: { role },
    create: { role, systemPrompt: target.systemPrompt, version, updatedBy: admin.username },
    update: { systemPrompt: target.systemPrompt, version, updatedBy: admin.username },
  });
  return NextResponse.json({ role: row.role, systemPrompt: row.systemPrompt, version: row.version });
}
