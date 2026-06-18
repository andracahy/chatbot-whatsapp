import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/session";
import { checkApiKey, apiKeyUnauthorized } from "@/lib/api-key";
import { runInsightDetection } from "@/lib/insights/detector";
import { logAiAction } from "@/lib/ai/tools";

// Jalankan deteksi insight (L5). Admin manual ATAU scheduler (X-API-Key).
export async function POST(req: Request) {
  const admin = await getAdminUser();
  if (!admin && !checkApiKey(req)) return apiKeyUnauthorized();

  const created = await runInsightDetection();
  await logAiAction({
    action: "insights.run",
    actorType: admin ? "USER" : "CRON",
    actorId: admin?.id ?? null,
    meta: { created },
  });
  return NextResponse.json({ ok: true, created });
}
