import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAdminUser, forbidden } from "@/lib/session";

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getAdminUser())) return forbidden();
  const { id } = await params;
  await prisma.knowledgeChunk.delete({ where: { id } }).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
