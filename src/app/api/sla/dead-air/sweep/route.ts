import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/session";
import { checkApiKey, apiKeyUnauthorized } from "@/lib/api-key";
import { sweepDeadAir } from "@/lib/sla/dead-air";

// Trigger sweep manual. Admin atau X-API-Key (scheduler). ?force=1 abaikan jam kerja.
export async function POST(req: Request) {
  const isAdmin = !!(await getAdminUser());
  if (!isAdmin && !checkApiKey(req)) return apiKeyUnauthorized();
  const force = new URL(req.url).searchParams.get("force") === "1";
  const result = await sweepDeadAir({ force });
  return NextResponse.json({ ok: true, ...result });
}
