import { NextResponse } from "next/server";
import { getSessionUser, unauthorized, botIdFilterFor } from "@/lib/session";
import { getActiveView, getPendingView, getSlaThresholds } from "@/lib/sla/tracker";

// Antrian "Belum Dibalas" + "Sedang Chat" — satu poll untuk dua section.
// pending: dari state tracker (otoritatif, no N+1), human-handled, elapsedMs
// jam-kerja + thresholds agar client tick counter live tanpa divergen.
// active: percakapan aktif ≤1 jam yang bukan pending & tidak di-blacklist.
export async function GET() {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const filter = botIdFilterFor(user);
  const [pending, active, thresholds] = await Promise.all([
    getPendingView(filter?.in),
    getActiveView(filter?.in),
    getSlaThresholds(),
  ]);

  return NextResponse.json({ pending, active, thresholds });
}
