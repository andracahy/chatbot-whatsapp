import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { toConversationView } from "@/lib/types";
import { conversationBlockScope } from "@/lib/ai/access-control";

// Satu percakapan (untuk auto-open dari dashboard saat tak ada di list awal).
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;
  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  const scope = await conversationBlockScope(conv);
  return NextResponse.json({ conversation: toConversationView(conv, scope) });
}

// Hapus percakapan (pesan ikut terhapus via cascade). File media di disk tidak
// dibersihkan (orphan minor, dapat diterima).
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;
  await prisma.conversation.delete({ where: { id } }).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
