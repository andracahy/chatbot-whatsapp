import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized, botFilterFor } from "@/lib/session";

// Daftar insiden dead-air (default OPEN). ?state=ALL untuk semua.
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const state = new URL(req.url).searchParams.get("state");
  const botFilter = botFilterFor(user);
  const [rows, bots] = await Promise.all([
    prisma.deadAirIncident.findMany({
      where: {
        ...(state === "ALL" || state === "RESOLVED"
          ? state === "RESOLVED"
            ? { state: "RESOLVED" }
            : {}
          : { state: "OPEN" }),
        ...(botFilter ? { botId: botFilter.id } : {}),
      },
      orderBy: { detectedAt: "desc" },
      take: 200,
    }),
    prisma.bot.findMany({ select: { id: true, name: true } }),
  ]);
  const nameOf = new Map(bots.map((b) => [b.id, b.name]));
  const incidents = rows.map((i) => ({ ...i, botName: nameOf.get(i.botId) ?? i.botId.slice(0, 8) }));
  return NextResponse.json({ incidents, openCount: incidents.filter((i) => i.state === "OPEN").length });
}
