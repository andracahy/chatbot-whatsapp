import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";

// Daftar percakapan (non-grup) yang ada pesannya pada tanggal tertentu — untuk
// halaman Export Call (bulk). Query param: botId, date=YYYY-MM-DD (WIB).
export async function GET(req: Request) {
  if (!(await getSessionUserId())) return unauthorized();

  const url = new URL(req.url);
  const botId = url.searchParams.get("botId") || "";
  const date = url.searchParams.get("date") || "";
  if (!botId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ sessions: [] });
  }

  const from = new Date(`${date}T00:00:00+07:00`);
  const to = new Date(`${date}T23:59:59.999+07:00`);

  // Pesan pada hari itu, dikelompokkan per percakapan.
  const grouped = await prisma.message.groupBy({
    by: ["conversationId"],
    where: { botId, timestamp: { gte: from, lte: to } },
    _count: { _all: true },
    _max: { timestamp: true },
  });
  if (grouped.length === 0) return NextResponse.json({ sessions: [] });

  const convs = await prisma.conversation.findMany({
    where: { id: { in: grouped.map((g) => g.conversationId) } },
    select: { id: true, name: true, phoneNumber: true, remoteJid: true },
  });
  const countById = new Map(grouped.map((g) => [g.conversationId, g]));

  const sessions = convs
    .filter((c) => !c.remoteJid.endsWith("@g.us")) // hanya chat personal
    .map((c) => {
      const g = countById.get(c.id);
      return {
        conversationId: c.id,
        name: c.name,
        phone: c.phoneNumber ?? c.remoteJid.split("@")[0],
        messageCount: g?._count._all ?? 0,
        lastMessageAt: g?._max.timestamp ?? null,
      };
    })
    .sort((a, b) => (b.lastMessageAt?.getTime() ?? 0) - (a.lastMessageAt?.getTime() ?? 0));

  return NextResponse.json({ sessions });
}
