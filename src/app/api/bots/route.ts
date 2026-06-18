import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { getBotManager } from "@/lib/baileys/bot-manager";
import { toBotView } from "@/lib/types";

const createSchema = z.object({
  name: z.string().min(1).max(60),
  role: z.enum(["SALES", "SUPPORT", "ADMIN", "SALES_INTERNAL"]),
});

export async function GET() {
  if (!(await getSessionUserId())) return unauthorized();
  const bots = await prisma.bot.findMany({
    orderBy: { createdAt: "desc" },
    include: { aiConfig: true },
  });
  return NextResponse.json({ bots: bots.map(toBotView) });
}

export async function POST(req: Request) {
  if (!(await getSessionUserId())) return unauthorized();

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }

  const bot = await prisma.bot.create({
    data: {
      name: parsed.data.name,
      role: parsed.data.role,
      status: "CONNECTING",
      aiConfig: { create: {} }, // Layer 0 config default
    },
    include: { aiConfig: true },
  });

  // Mulai koneksi -> QR akan dipush via Socket.IO ke frontend.
  getBotManager()
    .connect(bot.id)
    .catch(() => undefined);

  return NextResponse.json({ bot: toBotView(bot) }, { status: 201 });
}
