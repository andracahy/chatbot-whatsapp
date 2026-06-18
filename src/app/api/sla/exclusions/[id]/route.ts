import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAdminUser, forbidden } from "@/lib/session";
import { invalidateSlaExclusions } from "@/lib/sla/tracker";

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getAdminUser())) return forbidden();
  const { id } = await params;
  await prisma.slaExclusion.delete({ where: { id } }).catch(() => undefined);
  invalidateSlaExclusions();
  return NextResponse.json({ ok: true });
}
