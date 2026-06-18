import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAdminUser, forbidden } from "@/lib/session";

// Tandai insight dibaca (state ACK). Admin.
export async function PATCH(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getAdminUser())) return forbidden();
  const { id } = await params;
  await prisma.insight.update({ where: { id }, data: { state: "ACK" } }).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
