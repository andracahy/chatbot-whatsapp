import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized } from "@/lib/session";
import { exportConversationToCrmCall } from "@/lib/crm/call-export";
import { resolveUserCrmToken, CrmKeyError, type CallType } from "@/lib/crm/config";

// Export banyak percakapan dalam 1 hari → N record CRM Call (sequential).
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const body = (await req.json().catch(() => null)) as {
    date?: unknown;
    callType?: unknown;
    conversationIds?: unknown;
  } | null;

  const date = typeof body?.date === "string" ? body.date : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "Tanggal tidak valid (YYYY-MM-DD)" }, { status: 400 });
  }
  if (body?.callType !== "Inbound" && body?.callType !== "Outbound") {
    return NextResponse.json({ error: "callType tidak valid" }, { status: 400 });
  }
  const ids = Array.isArray(body?.conversationIds)
    ? body!.conversationIds.filter((x): x is string => typeof x === "string")
    : [];
  if (ids.length === 0) {
    return NextResponse.json({ error: "Pilih minimal 1 session" }, { status: 400 });
  }
  if (ids.length > 50) {
    return NextResponse.json({ error: "Maksimal 50 session per export" }, { status: 400 });
  }

  // Pre-check token sekali — gagal cepat kalau belum diatur.
  try {
    await resolveUserCrmToken(user.id);
  } catch (err) {
    if (err instanceof CrmKeyError) {
      return NextResponse.json({ error: err.message, errorCode: err.code }, { status: err.status });
    }
    throw err;
  }

  const from = new Date(`${date}T00:00:00+07:00`);
  const to = new Date(`${date}T23:59:59.999+07:00`);

  const convs = await prisma.conversation.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, phoneNumber: true, remoteJid: true },
  });
  const byId = new Map(convs.map((c) => [c.id, c]));

  const results: { conversationId: string; status: "success" | "failed"; error?: string; attachedImages?: number }[] = [];
  let succeeded = 0;

  for (const id of ids) {
    const c = byId.get(id);
    const nama = c?.name || c?.phoneNumber || c?.remoteJid.split("@")[0] || "Customer";
    const res = await exportConversationToCrmCall({
      conversationId: id,
      dateFilter: { from, to },
      callType: body.callType as CallType,
      subject: `Chat WhatsApp ${nama} ${date}`,
      callPurpose: "Spec",
      userId: user.id,
    });
    if (res.success) {
      succeeded++;
      results.push({ conversationId: id, status: "success", attachedImages: res.attachedImages });
    } else {
      results.push({ conversationId: id, status: "failed", error: res.error });
    }
  }

  return NextResponse.json({
    success: true,
    total: ids.length,
    succeeded,
    failed: ids.length - succeeded,
    results,
  });
}
