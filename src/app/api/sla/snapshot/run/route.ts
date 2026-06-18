import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/session";
import { checkApiKey, apiKeyUnauthorized } from "@/lib/api-key";
import { buildDailySnapshots } from "@/lib/sla/snapshot";

// Bangun snapshot harian. Admin atau X-API-Key. ?date=YYYY-MM-DD (default hari ini WIB).
export async function POST(req: Request) {
  const isAdmin = !!(await getAdminUser());
  if (!isAdmin && !checkApiKey(req)) return apiKeyUnauthorized();
  const dateParam = new URL(req.url).searchParams.get("date");
  const date = dateParam ? new Date(`${dateParam}T12:00:00+07:00`) : undefined;
  const count = await buildDailySnapshots(date);
  return NextResponse.json({ ok: true, snapshots: count });
}
