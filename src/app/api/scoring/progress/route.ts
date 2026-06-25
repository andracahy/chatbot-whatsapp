import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/session";
import { getBulkProgress } from "@/lib/scoring/scorer";

// Progress run bulk "Nilai semua" (admin-only). Dibaca UI lewat polling untuk
// menampilkan total/berhasil/gagal/dilewati/sisa secara live. State hidup di
// globalThis (lihat scorer.ts) — sumber kebenaran sama dgn yang sedang berjalan.
export async function GET() {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const p = getBulkProgress();
  const processed = p.ok + p.failed + p.skipped;
  return NextResponse.json({
    ...p,
    processed,
    remaining: Math.max(0, p.total - processed),
  });
}
