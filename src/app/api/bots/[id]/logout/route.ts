import { NextResponse } from "next/server";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { getBotManager } from "@/lib/baileys/bot-manager";

// Logout bot dari WhatsApp (hapus session). Bot tetap ada, bisa scan ulang.
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;
  await getBotManager().logout(id);
  return NextResponse.json({ ok: true });
}
