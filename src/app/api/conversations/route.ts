import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { toConversationView } from "@/lib/types";
import { buildBlockedChecker } from "@/lib/ai/access-control";

// Daftar percakapan (opsional filter by botId), terbaru di atas.
export async function GET(req: Request) {
  if (!(await getSessionUserId())) return unauthorized();

  const botId = new URL(req.url).searchParams.get("botId");
  const conversations = await prisma.conversation.findMany({
    where: botId ? { botId } : undefined,
    orderBy: { lastMessageAt: "desc" },
    take: 200,
  });

  const isBlocked = await buildBlockedChecker([
    ...new Set(conversations.map((c) => c.botId)),
  ]);

  return NextResponse.json({
    conversations: conversations.map((c) => toConversationView(c, isBlocked(c))),
  });
}
