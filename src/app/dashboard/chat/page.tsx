import { prisma } from "@/lib/db";
import ChatClient from "@/components/chat-client";
import { toConversationView, toBotView } from "@/lib/types";
import { requirePageAccess } from "@/lib/session";
import { buildBlockedChecker } from "@/lib/ai/access-control";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  await requirePageAccess("chat");
  const [bots, conversations] = await Promise.all([
    prisma.bot.findMany({
      orderBy: { createdAt: "desc" },
      include: { aiConfig: true },
    }),
    prisma.conversation.findMany({
      orderBy: { lastMessageAt: "desc" },
      take: 200,
    }),
  ]);

  const isBlocked = await buildBlockedChecker([
    ...new Set(conversations.map((c) => c.botId)),
  ]);

  return (
    <ChatClient
      bots={bots.map(toBotView)}
      initialConversations={conversations.map((c) =>
        toConversationView(c, isBlocked(c)),
      )}
    />
  );
}
