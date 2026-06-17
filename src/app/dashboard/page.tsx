import { prisma } from "@/lib/db";
import DashboardClient from "@/components/dashboard-client";
import type { BotView } from "@/lib/types";

// Status bot bisa berubah realtime -> jangan cache.
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const bots = await prisma.bot.findMany({ orderBy: { createdAt: "desc" } });
  const initialBots: BotView[] = bots.map((b) => ({
    id: b.id,
    name: b.name,
    role: b.role,
    phoneNumber: b.phoneNumber,
    status: b.status,
    createdAt: b.createdAt.toISOString(),
  }));

  return <DashboardClient initialBots={initialBots} />;
}
