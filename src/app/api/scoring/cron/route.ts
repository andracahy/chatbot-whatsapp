import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/session";
import { checkApiKey, apiKeyUnauthorized } from "@/lib/api-key";
import { scoreRecent } from "@/lib/scoring/scorer";
import { logAiAction } from "@/lib/ai/tools";

// Batch scoring untuk scheduler eksternal (X-API-Key) ATAU admin manual.
export async function POST(req: Request) {
  const admin = await getAdminUser();
  if (!admin && !checkApiKey(req)) return apiKeyUnauthorized();

  const url = new URL(req.url);
  const maxAgeDays = Math.min(
    30,
    Math.max(1, Number(url.searchParams.get("days")) || 7),
  );
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 50));

  const scored = await scoreRecent(maxAgeDays, limit);
  await logAiAction({
    action: "score.batch",
    actorType: admin ? "USER" : "CRON",
    actorId: admin?.id ?? null,
    meta: { scored, maxAgeDays, limit },
  });
  return NextResponse.json({ ok: true, scored });
}
