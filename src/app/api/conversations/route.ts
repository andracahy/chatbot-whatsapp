import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { toConversationView } from "@/lib/types";

// Daftar percakapan (opsional filter by botId), terbaru di atas.
export async function GET(req: Request) {
  if (!(await getSessionUserId())) return unauthorized();

  const botId = new URL(req.url).searchParams.get("botId");
  const conversations = await prisma.conversation.findMany({
    where: botId ? { botId } : undefined,
    orderBy: { lastMessageAt: "desc" },
    take: 200,
  });

  return NextResponse.json({
    conversations: conversations.map(toConversationView),
  });
}
