import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized, botFilterFor } from "@/lib/session";
import { resolveRange } from "@/lib/perf-range";
import { readStoredScore, SALES_ROLES } from "@/lib/scoring/schema";

const ENGAGED_MIN_PER_SIDE = 3; // ≥3 pesan masuk DAN ≥3 keluar = "ngobrol aktif"
// Corong = order pelanggan. Hanya role SALES (lihat SALES_ROLES) yang relevan:
// admin/support/internal tak menghasilkan order → kalau diikutkan menggelembungkan
// puncak corong & mengotori breakdown outcome.

// Corong (Funnel) + hasil percakapan (Outcomes). conversations/engaged dihitung
// dari jumlah pesan; quoted/ordered dari `outcome` (TranscriptScore.scores JSON).
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const url = new URL(req.url);
  const { since, until } = resolveRange(url, { defaultDays: 30, maxDays: 90 });
  const botFilter = botFilterFor(user);
  const allowed = botFilter?.id.in;
  const reqBot = url.searchParams.get("botId");
  // Filter per-bot opsional, tetap hormati RBAC.
  const botIdWhere =
    reqBot && (!allowed || allowed.includes(reqBot))
      ? { botId: reqBot }
      : botFilter
        ? { botId: botFilter.id }
        : {};
  const convWhere = {
    type: "DIRECT" as const,
    lastMessageAt: { gte: since, lte: until },
    bot: { role: { in: [...SALES_ROLES] } },
    ...botIdWhere,
  };

  const [conversations, msgGroups, scores] = await Promise.all([
    prisma.conversation.count({ where: convWhere }),
    prisma.message.groupBy({
      by: ["conversationId", "direction"],
      where: { conversation: convWhere },
      _count: { _all: true },
    }),
    prisma.transcriptScore.findMany({
      where: {
        scoredAt: { gte: since, lte: until },
        status: "SCORED",
        // TranscriptScore tak punya relasi bot → filter role via conversation.
        conversation: { bot: { role: { in: [...SALES_ROLES] } } },
        ...botIdWhere,
      },
      select: { scores: true },
    }),
  ]);

  // engaged: ≥3 masuk & ≥3 keluar.
  const perConv = new Map<string, { in: number; out: number }>();
  for (const g of msgGroups) {
    const e = perConv.get(g.conversationId) ?? { in: 0, out: 0 };
    if (g.direction === "OUTBOUND") e.out += g._count._all;
    else e.in += g._count._all;
    perConv.set(g.conversationId, e);
  }
  let engaged = 0;
  for (const e of perConv.values()) {
    if (e.in >= ENGAGED_MIN_PER_SIDE && e.out >= ENGAGED_MIN_PER_SIDE) engaged++;
  }

  // outcome breakdown.
  const oc = { ordered: 0, quoted: 0, declined: 0, referred: 0, fizzled: 0, other: 0 };
  for (const s of scores) {
    const o = readStoredScore(s.scores).outcome;
    if (o === "ordered") oc.ordered++;
    else if (o === "quoted") oc.quoted++;
    else if (o === "declined") oc.declined++;
    else if (o === "referred") oc.referred++;
    else if (o === "fizzled") oc.fizzled++;
    else oc.other++; // info_only / awaiting / unknown
  }
  const totalScored = scores.length;
  const ordered = oc.ordered;
  const quoted = oc.ordered + oc.quoted; // "dapat penawaran" termasuk yang jadi order

  const raw = [
    { key: "conversations", label: "Chat Masuk", count: conversations },
    { key: "engaged", label: "Ngobrol Aktif", count: engaged },
    { key: "quoted", label: "Dapat Penawaran", count: quoted },
    { key: "ordered", label: "Jadi Order", count: ordered },
  ];
  const top = raw[0].count || 1;
  const steps = raw.map((s, i) => ({
    ...s,
    pctOfTotal: Math.round((s.count / top) * 1000) / 10,
    convFromPrev: i === 0 ? null : raw[i - 1].count ? Math.round((s.count / raw[i - 1].count) * 1000) / 10 : 0,
  }));

  // tahap paling bocor (penurunan absolut terbesar antar tahap).
  let biggestLeak: { from: string; to: string; drop: number } | null = null;
  for (let i = 1; i < raw.length; i++) {
    const drop = raw[i - 1].count - raw[i].count;
    if (drop > 0 && (!biggestLeak || drop > biggestLeak.drop)) {
      biggestLeak = { from: raw[i - 1].label, to: raw[i].label, drop };
    }
  }

  return NextResponse.json({
    steps,
    biggestLeak,
    outcomes: {
      ...oc,
      total: totalScored,
      resolutionRate: totalScored
        ? Math.round(((oc.ordered + oc.declined + oc.referred) / totalScored) * 100)
        : 0,
    },
  });
}
