import { NextResponse } from "next/server";
import { z } from "zod";
import type { BotRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getAdminUser, forbidden } from "@/lib/session";
import { defaultRolePrompt } from "@/lib/scoring/prompts";

const ROLES = ["SALES", "SUPPORT", "ADMIN", "SALES_INTERNAL"] as const;

// Prompt penilaian per-role (L3/AI layer): editable admin tanpa deploy.
export async function GET(req: Request) {
  if (!(await getAdminUser())) return forbidden();
  const role = new URL(req.url).searchParams.get("role") || "SALES";
  if (!(ROLES as readonly string[]).includes(role)) {
    return NextResponse.json({ error: "Role tidak valid" }, { status: 400 });
  }
  const row = await prisma.scoringPrompt.findUnique({ where: { role: role as BotRole } }).catch(() => null);
  return NextResponse.json({
    role,
    systemPrompt: row?.systemPrompt ?? defaultRolePrompt(role),
    version: row?.version ?? 0,
    isDefault: !row,
  });
}

const putSchema = z.object({
  role: z.enum(ROLES),
  systemPrompt: z.string().min(10).max(4000),
});

export async function PUT(req: Request) {
  const admin = await getAdminUser();
  if (!admin) return forbidden();
  const parsed = putSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }
  const { role, systemPrompt } = parsed.data;
  const existing = await prisma.scoringPrompt.findUnique({ where: { role } });
  const row = await prisma.scoringPrompt.upsert({
    where: { role },
    create: { role, systemPrompt, version: 1, updatedBy: admin.username },
    update: { systemPrompt, version: (existing?.version ?? 0) + 1, updatedBy: admin.username },
  });
  return NextResponse.json({ role: row.role, systemPrompt: row.systemPrompt, version: row.version });
}
