import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized, botFilterFor } from "@/lib/session";
import { resolveRange } from "@/lib/perf-range";
import { KPI_DIMS, readStoredScore, kpiFlags } from "@/lib/scoring/schema";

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

  // Mode "belum dinilai": percakapan DIRECT tanpa skor SCORED. Filter via relasi
  // di DB (tanpa memuat semua id ter-skor ke memori).
  if (unscored) {
    const convs = await prisma.conversation.findMany({
      where: {
        type: "DIRECT",
        lastMessageAt: { gte: since, lte: until },
        // "Belum dinilai" = belum punya baris terminal sama sekali, atau masih
        // antre. FAILED (sudah dicoba, lihat di daftar utama) & SKIPPED (terlalu
        // pendek) DIKECUALIKAN — tak dianggap "belum dinilai".
        OR: [
          { transcriptScore: { is: null } },
          { transcriptScore: { status: { in: ["PENDING", "SCORING"] } } },
        ],
        ...botWhere,
      },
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
    // SKIPPED (transkrip terlalu pendek) sengaja TIDAK ditampilkan di daftar —
    // bikin nyampah. FAILED tetap tampil (ada badge "Gagal" + tombol coba lagi).
    where: { scoredAt: { gte: since, lte: until }, status: { not: "SKIPPED" }, ...botWhere },
    orderBy: { scoredAt: "desc" },
    take: 1000,
  });
  const convs = await prisma.conversation.findMany({
    where: { id: { in: rows.map((r) => r.conversationId) } },
    select: { id: true, name: true, remoteJid: true, lastMessageAt: true },
  });
  const convOf = new Map(convs.map((c) => [c.id, c]));

  const all = rows.map((r) => {
    const p = readStoredScore(r.scores);
    const kpis: Record<string, number> = {};
    for (const k of KPI_DIMS) kpis[k] = p[k];
    const conv = convOf.get(r.conversationId);
    // STALE: sudah SCORED tapi ada chat baru sesudah dinilai → skor basi (perlu
    // re-score). Koreksi manusia tak dihitung stale (dilindungi, tak di-re-score).
    const stale =
      r.status === "SCORED" && !p.correctedBy &&
      conv?.lastMessageAt != null && conv.lastMessageAt > r.scoredAt;
    return {
      conversationId: r.conversationId, botId: r.botId,
      botName: nameOfBot.get(r.botId) ?? r.botId.slice(0, 8),
      name: conv?.name ?? null, remoteJid: conv?.remoteJid ?? "",
      composite: p.composite,
      kpis,
      outcome: p.outcome,
      summary: p.summary ?? r.reasoning,
      failureReason: p.failureReason,
      status: r.status,
      error: r.error, // alasan FAILED ("AI tak mengembalikan hasil") / SKIPPED ("transkrip < 2 turn")
      stale,
      scoredAt: r.scoredAt.toISOString(),
      corrected: Boolean(p.correctedBy),
      scored: true,
      flags: kpiFlags(p),
    };
  });
  const staleCount = all.filter((x) => x.stale).length;

  // Hitung percakapan yang BELUM dinilai (untuk header) — filter sama dgn mode unscored.
  const unscoredCount = await prisma.conversation.count({
    where: {
      type: "DIRECT",
      lastMessageAt: { gte: since, lte: until },
      OR: [
        { transcriptScore: { is: null } },
        { transcriptScore: { status: { in: ["PENDING", "SCORING"] } } },
      ],
      ...botWhere,
    },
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
    unscoredCount,
    staleCount,
  });
}
