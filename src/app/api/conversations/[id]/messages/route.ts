import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { toMessageView } from "@/lib/types";

// Pesan dalam satu percakapan, urut waktu naik.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;

  const messages = await prisma.message.findMany({
    where: { conversationId: id },
    orderBy: { timestamp: "asc" },
    take: 500,
    include: { reactions: { where: { emoji: { not: "" } } } },
  });

  return NextResponse.json({
    messages: messages.map((m) => toMessageView(m, m.reactions)),
  });
}
