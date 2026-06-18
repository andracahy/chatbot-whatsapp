import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized } from "@/lib/session";

const schema = z.object({ displayName: z.string().max(60).nullable() });

export async function GET() {
  const user = await getSessionUser();
  if (!user) return unauthorized();
  return NextResponse.json({
    profile: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
    },
  });
}

export async function PUT(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { displayName: parsed.data.displayName?.trim() || null },
    select: { displayName: true },
  });
  return NextResponse.json({ displayName: updated.displayName });
}
