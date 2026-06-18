import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";

// Clear-memory non-destruktif: set batas bawah konteks AI ke sekarang.
// Transkrip chat tetap utuh; AI "lupa" giliran sebelumnya.
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;
  const conv = await prisma.conversation
    .update({ where: { id }, data: { memoryResetAt: new Date() } })
    .catch(() => null);
  if (!conv) {
    return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
