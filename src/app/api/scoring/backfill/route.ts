import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/session";
import { checkApiKey, apiKeyUnauthorized } from "@/lib/api-key";
import { runBackfillGuarded } from "@/lib/scoring/scorer";
import { logAiAction } from "@/lib/ai/tools";

// Skor percakapan yang BELUM dinilai (backfill). Admin atau X-API-Key (scheduler).
// Pakai runBackfillGuarded → berbagi re-entrancy guard dengan schedule in-process
// agar manual + schedule tak tumpang tindih. scored=-1 berarti dilewati (run lain
// sedang jalan). Mode async (tombol UI bulk): jalan di latar belakang, balas cepat,
// hindari timeout proxy saat batch besar.
export async function POST(req: Request) {
  const admin = await getAdminUser();
  if (!admin && !checkApiKey(req)) return apiKeyUnauthorized();

  const url = new URL(req.url);
  const maxAgeDays = Math.min(365, Math.max(1, Number(url.searchParams.get("days")) || 30));
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 50));
  const isAsync = url.searchParams.get("async") === "1";

  const actorType = admin ? "USER" : "CRON";
  const actorId = admin?.id ?? null;

  if (isAsync) {
    void runBackfillGuarded(maxAgeDays, limit)
      .then((scored) => {
        if (scored < 0) return; // dilewati guard → tak perlu log
        return logAiAction({
          action: "score.batch",
          actorType,
          actorId,
          meta: { scored, maxAgeDays, limit, mode: "backfill-async" },
        });
      })
      .catch(() => undefined);
    return NextResponse.json({ ok: true, started: true });
  }

  const scored = await runBackfillGuarded(maxAgeDays, limit);
  if (scored >= 0) {
    await logAiAction({
      action: "score.batch",
      actorType,
      actorId,
      meta: { scored, maxAgeDays, limit, mode: "backfill" },
    });
  }
  return NextResponse.json({ ok: true, scored, skipped: scored < 0 });
}
