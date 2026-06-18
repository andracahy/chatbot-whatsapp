import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";

const schema = z.object({ takenOver: z.boolean() });

// Toggle takeover manual: bila true, auto-reply AI dijeda untuk chat ini.
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }

  const conv = await prisma.conversation
    .update({
      where: { id },
      data: { takenOver: parsed.data.takenOver },
      select: { id: true, takenOver: true },
    })
    .catch(() => null);

  if (!conv) {
    return NextResponse.json(
      { error: "Percakapan tidak ditemukan" },
      { status: 404 },
    );
  }
  return NextResponse.json({ conversation: conv });
}
