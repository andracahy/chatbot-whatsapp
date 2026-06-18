import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized, botFilterFor } from "@/lib/session";

// Daftar insight (default OPEN). RBAC: operator hanya bot yang diizinkan (atau
// insight lintas-bot botId null). ?state=OPEN|ACK|ALL.
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const state = new URL(req.url).searchParams.get("state") || "OPEN";
  const botFilter = botFilterFor(user);
  const insights = await prisma.insight.findMany({
    where: {
      ...(state === "ALL" ? {} : { state: state === "ACK" ? "ACK" : "OPEN" }),
      ...(botFilter ? { OR: [{ botId: { in: botFilter.id.in } }, { botId: null }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return NextResponse.json({ insights });
}
