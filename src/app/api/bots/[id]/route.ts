import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { getBotManager } from "@/lib/baileys/bot-manager";
import { invalidateBotName } from "@/lib/baileys/message-store";
import { toBotView } from "@/lib/types";

const daySchema = z.object({ open: z.string(), close: z.string() }).nullable();
const workingHoursSchema = z.object({
  enabled: z.boolean(),
  timezone: z.string().optional(),
  days: z.record(z.string(), daySchema).optional(),
  closedMessage: z.string().optional(),
});

// Satu endpoint settings: identitas bot + fitur grup/jam kerja + config AI (L0).
const patchSchema = z.object({
  name: z.string().min(1).max(60).optional(),
  role: z.enum(["SALES", "SUPPORT", "ADMIN", "SALES_INTERNAL"]).optional(),
  groupMentionEnabled: z.boolean().optional(),
  workingHours: workingHoursSchema.nullable().optional(),
  aiConfig: z
    .object({
      enabled: z.boolean().optional(),
      provider: z.string().optional(),
      model: z.string().nullable().optional(),
      systemPrompt: z.string().nullable().optional(),
      temperature: z.number().min(0).max(2).optional(),
    })
    .optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }
  const { aiConfig, workingHours, ...rest } = parsed.data;

  const data: Prisma.BotUpdateInput = { ...rest };
  // Json nullable: null eksplisit -> DbNull; objek -> simpan; undefined -> abaikan.
  if (workingHours !== undefined) {
    data.workingHours = workingHours === null ? Prisma.DbNull : workingHours;
  }
  if (aiConfig) {
    data.aiConfig = { upsert: { create: aiConfig, update: aiConfig } };
  }

  const bot = await prisma.bot.update({
    where: { id },
    data,
    include: { aiConfig: true },
  });

  // Bot di-rename → buang cache nama agar mention pakai nama baru.
  if (rest.name !== undefined) invalidateBotName(id);

  return NextResponse.json({ bot: toBotView(bot) });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;
  await getBotManager().deleteBot(id);
  return NextResponse.json({ ok: true });
}
