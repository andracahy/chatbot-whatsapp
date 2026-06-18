import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getAdminUser, forbidden } from "@/lib/session";
import { normalizeIdentifier } from "@/lib/ai/access-control";

const createSchema = z.object({
  identifier: z.string().min(3), // nomor/JID
  scope: z.enum(["GLOBAL", "PER_BOT"]).default("GLOBAL"),
  botId: z.string().nullable().optional(),
  note: z.string().max(200).optional(),
});

export async function GET() {
  if (!(await getAdminUser())) return forbidden();
  const entries = await prisma.accessControl.findMany({
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ entries });
}

export async function POST(req: Request) {
  if (!(await getAdminUser())) return forbidden();

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }
  if (parsed.data.scope === "PER_BOT" && !parsed.data.botId) {
    return NextResponse.json(
      { error: "botId wajib untuk scope PER_BOT" },
      { status: 400 },
    );
  }

  const entry = await prisma.accessControl.create({
    data: {
      ...parsed.data,
      identifier: normalizeIdentifier(parsed.data.identifier),
      botId: parsed.data.scope === "PER_BOT" ? parsed.data.botId : null,
    },
  });
  return NextResponse.json({ entry }, { status: 201 });
}
