import { prisma } from "@/lib/db";
import DashboardClient from "@/components/dashboard-client";
import { toBotView } from "@/lib/types";
import { requirePageAccess } from "@/lib/session";

// Status bot bisa berubah realtime -> jangan cache.
export const dynamic = "force-dynamic";

export default async function BotsPage() {
  const [bots] = await Promise.all([
    prisma.bot.findMany({
      orderBy: { createdAt: "desc" },
      include: { aiConfig: true },
    }),
    requirePageAccess("bots"),
  ]);
  return <DashboardClient initialBots={bots.map(toBotView)} />;
}
