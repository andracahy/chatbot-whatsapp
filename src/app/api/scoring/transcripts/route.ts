import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized, botFilterFor } from "@/lib/session";
import { resolveRange } from "@/lib/perf-range";

const KPI = ["helpfulness", "clarity", "politeness", "resolution"] as const;
const FLAG_LABEL: Record<string, string> = {
  helpfulness: "Membantu", clarity: "Kejelasan", politeness: "Kesopanan", resolution: "Tuntas",
};

// Daftar percakapan ter-skor (filter + paginasi). Mode `unscored=1` → percakapan
// DIRECT yang BELUM dinilai (untuk skor manual). RBAC botFilterFor.
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const url = new URL(req.url);
  const { since, until } = resolveRange(url, { defaultDays: 30, maxDays: 90 });
  const botId = url.searchParams.get("botId");
  const outcome = url.searchParams.get("outcome");
  const statusFilter = url.searchParams.get("status"); // SCORED|FAILED|...
  const flagged = url.searchParams.get("flagged") === "1";
  const unscored = url.searchParams.get("unscored") === "1";
  const q = (url.searchParams.get("q") || "").trim();
  const qLower = q.toLowerCase();
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 30));
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);

  const botFilter = botFilterFor(user);
  const allowed = botFilter?.id.in;
  const botWhere =
    botId && (!allowed || allowed.includes(botId)) ? { botId } : botFilter ? { botId: botFilter.id } : {};

  const bots = await prisma.bot.findMany({ select: { id: true, name: true } });
  const nameOfBot = new Map(bots.map((b) => [b.id, b.name]));

  // Mode "belum dinilai": percakapan DIRECT tanpa skor SCORED.
  if (unscored) {
    const scored = await prisma.transcriptScore.findMany({ where: { status: "SCORED" }, select: { conversationId: true } });
    const scoredIds = scored.map((s) => s.conversationId);
    const convs = await prisma.conversation.findMany({
      where: { type: "DIRECT", lastMessageAt: { gte: since, lte: until }, id: { notIn: scoredIds }, ...botWhere },
      orderBy: { lastMessageAt: "desc" },
      take: 500,
      select: { id: true, botId: true, name: true, remoteJid: true, lastMessageAt: true },
    });
    const all = convs
      .filter((c) => !q || c.name?.toLowerCase().includes(qLower) || c.remoteJid.includes(q))
      .map((c) => ({
        conversationId: c.id, botId: c.botId, botName: nameOfBot.get(c.botId) ?? c.botId.slice(0, 8),
        name: c.name, remoteJid: c.remoteJid, scored: false,
        scoredAt: c.lastMessageAt?.toISOString() ?? null,
        composite: null, kpis: {}, outcome: null, status: "UNSCORED", summary: null, failureReason: null, flags: [],
      }));
    return NextResponse.json({ items: all.slice(offset, offset + limit), total: all.length, hasMore: offset + limit < all.length });
  }

  const rows = await prisma.transcriptScore.findMany({
    where: { scoredAt: { gte: since, lte: until }, ...botWhere },
    orderBy: { scoredAt: "desc" },
    take: 1000,
  });
  const convs = await prisma.conversation.findMany({
    where: { id: { in: rows.map((r) => r.conversationId) } },
    select: { id: true, name: true, remoteJid: true },
  });
  const convOf = new Map(convs.map((c) => [c.id, c]));

  const all = rows.map((r) => {
    const s = r.scores as Record<string, unknown>;
    const kpis: Record<string, number> = {};
    const flags: string[] = [];
    for (const k of KPI) {
      const v = Number(s[k]) || 0;
      kpis[k] = v;
      if (v > 0 && v < 3) flags.push(FLAG_LABEL[k]);
    }
    const conv = convOf.get(r.conversationId);
    return {
      conversationId: r.conversationId, botId: r.botId,
      botName: nameOfBot.get(r.botId) ?? r.botId.slice(0, 8),
      name: conv?.name ?? null, remoteJid: conv?.remoteJid ?? "",
      composite: Number(s.composite) || 0,
      kpis,
      outcome: typeof s.outcome === "string" ? s.outcome : "unknown",
      summary: typeof s.summary === "string" ? s.summary : r.reasoning,
      failureReason: typeof s.failureReason === "string" ? s.failureReason : null,
      status: r.status,
      scoredAt: r.scoredAt.toISOString(),
      corrected: Boolean((s as { correctedBy?: string }).correctedBy),
      scored: true,
      flags,
    };
  });

  const filtered = all.filter((x) => {
    if (statusFilter && x.status !== statusFilter) return false;
    if (outcome && x.outcome !== outcome) return false;
    if (flagged && x.flags.length === 0) return false;
    if (q && !(x.name?.toLowerCase().includes(qLower) || x.remoteJid.includes(q))) return false;
    return true;
  });

  return NextResponse.json({
    items: filtered.slice(offset, offset + limit),
    total: filtered.length,
    hasMore: offset + limit < filtered.length,
  });
}
