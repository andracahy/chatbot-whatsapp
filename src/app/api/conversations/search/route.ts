import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized, botIdFilterFor } from "@/lib/session";
import { toConversationView } from "@/lib/types";
import { buildBlockedChecker } from "@/lib/ai/access-control";

// Cari percakapan berdasarkan nama / nomor / cuplikan pesan terakhir.
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2) return NextResponse.json({ conversations: [] });

  const botFilter = botIdFilterFor(user);
  const conversations = await prisma.conversation.findMany({
    where: {
      ...(botFilter ? { botId: botFilter } : {}),
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { remoteJid: { contains: q } },
        { lastMessageText: { contains: q, mode: "insensitive" } },
      ],
    },
    orderBy: { lastMessageAt: "desc" },
    take: 50,
  });
  const isBlocked = await buildBlockedChecker([
    ...new Set(conversations.map((c) => c.botId)),
  ]);

  return NextResponse.json({
    conversations: conversations.map((c) => toConversationView(c, isBlocked(c))),
  });
}
