import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionUser, getAdminUser, unauthorized, forbidden } from "@/lib/session";
import { getSlaThresholds, invalidateSlaThresholds } from "@/lib/sla/tracker";

const patchSchema = z
  .object({
    warningMs: z.number().int().min(1000).max(3_600_000),
    breachMs: z.number().int().min(1000).max(3_600_000),
  })
  .refine((d) => d.warningMs < d.breachMs, {
    message: "warning harus < breach",
  });

export async function GET() {
  if (!(await getSessionUser())) return unauthorized();
  return NextResponse.json({ config: await getSlaThresholds() });
}

export async function PATCH(req: Request) {
  if (!(await getAdminUser())) return forbidden();
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }
  const cfg = await prisma.slaConfig.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", ...parsed.data },
    update: parsed.data,
  });
  invalidateSlaThresholds();
  return NextResponse.json({
    config: { warningMs: cfg.warningMs, breachMs: cfg.breachMs },
  });
}
