import { NextResponse } from "next/server";
import { getSessionUser, unauthorized } from "@/lib/session";
import { exportConversationToCrmCall } from "@/lib/crm/call-export";
import { VALID_CALL_PURPOSES, type CallPurpose, type CallType } from "@/lib/crm/config";

// Export pesan terpilih (single mode) → 1 record CRM Call SmartJMP.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const { id } = await params;

  const body = (await req.json().catch(() => null)) as {
    messageIds?: unknown;
    callType?: unknown;
    subject?: unknown;
    callPurpose?: unknown;
    idRelated?: unknown;
  } | null;

  const messageIds = Array.isArray(body?.messageIds) ? body!.messageIds.filter((x): x is string => typeof x === "string") : [];
  if (messageIds.length === 0) {
    return NextResponse.json({ error: "Pilih minimal 1 pesan" }, { status: 400 });
  }
  if (body?.callType !== "Inbound" && body?.callType !== "Outbound") {
    return NextResponse.json({ error: "callType tidak valid" }, { status: 400 });
  }
  const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
  if (!subject || subject.length > 200) {
    return NextResponse.json({ error: "Subject wajib (max 200 karakter)" }, { status: 400 });
  }
  if (!VALID_CALL_PURPOSES.includes(body?.callPurpose as CallPurpose)) {
    return NextResponse.json({ error: "callPurpose tidak valid" }, { status: 400 });
  }
  let idRelated: number | null = null;
  if (body?.idRelated != null) {
    const n = Number(body.idRelated);
    if (!Number.isInteger(n) || n <= 0) {
      return NextResponse.json({ error: "idRelated tidak valid" }, { status: 400 });
    }
    idRelated = n;
  }

  const result = await exportConversationToCrmCall({
    conversationId: id,
    messageIds,
    callType: body.callType as CallType,
    subject,
    callPurpose: body.callPurpose as CallPurpose,
    idRelated,
    userId: user.id,
  });

  return NextResponse.json(
    result.success
      ? { success: true, message: result.message, attachedImages: result.attachedImages }
      : { success: false, error: result.error, errorCode: result.errorCode, detail: result.detail },
    { status: result.status },
  );
}
