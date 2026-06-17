import { prisma } from "@/lib/db";
import ChatClient from "@/components/chat-client";
import { toConversationView, type BotView } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const [bots, conversations] = await Promise.all([
    prisma.bot.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.conversation.findMany({
      orderBy: { lastMessageAt: "desc" },
      take: 200,
    }),
  ]);

  const botViews: BotView[] = bots.map((b) => ({
    id: b.id,
    name: b.name,
    role: b.role,
    phoneNumber: b.phoneNumber,
    status: b.status,
    createdAt: b.createdAt.toISOString(),
  }));

  return (
    <ChatClient
      bots={botViews}
      initialConversations={conversations.map(toConversationView)}
    />
  );
}
