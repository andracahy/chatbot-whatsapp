import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { toCsv } from "@/lib/export/csv";

// Export transkrip percakapan ke CSV (native, tanpa dependency).
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;

  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv) {
    return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  }

  const messages = await prisma.message.findMany({
    where: { conversationId: id },
    orderBy: { timestamp: "asc" },
    select: {
      timestamp: true,
      direction: true,
      senderName: true,
      type: true,
      text: true,
    },
  });

  const csv = toCsv(
    messages.map((m) => ({
      waktu: m.timestamp.toISOString(),
      arah: m.direction,
      pengirim: m.senderName ?? "",
      tipe: m.type,
      teks: m.text ?? "",
    })),
    ["waktu", "arah", "pengirim", "tipe", "teks"],
  );

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="chat-${id}.csv"`,
    },
  });
}
