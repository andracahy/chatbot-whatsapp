import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/session";
import { checkApiKey, apiKeyUnauthorized } from "@/lib/api-key";
import { backfillUnscored } from "@/lib/scoring/scorer";

// Skor percakapan yang belum dinilai. Admin atau X-API-Key (scheduler).
export async function POST(req: Request) {
  const isAdmin = !!(await getAdminUser());
  if (!isAdmin && !checkApiKey(req)) return apiKeyUnauthorized();

  const url = new URL(req.url);
  const maxAgeDays = Math.min(365, Math.max(1, Number(url.searchParams.get("days")) || 30));
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 50));

  const scored = await backfillUnscored(maxAgeDays, limit);
  return NextResponse.json({ ok: true, scored });
}
