import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized } from "@/lib/session";
import { decrypt } from "@/lib/crypto";
import { CRM_CONFIG, SMARTJMP_ENDPOINTS, smartjmpBaseUrl } from "@/lib/crm/config";

// Validasi API key CRM via call murah ke SmartJMP (account lookup phone dummy).
// Body opsional { apiKey } → test sebelum save; tanpa body → pakai stored key.
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const body = (await req.json().catch(() => null)) as { apiKey?: unknown } | null;
  let token: string | undefined;
  if (typeof body?.apiKey === "string" && body.apiKey.trim()) {
    token = body.apiKey.trim();
  } else {
    const u = await prisma.user.findUnique({
      where: { id: user.id },
      select: { crmApiKey: true },
    });
    if (!u?.crmApiKey) {
      return NextResponse.json({ valid: false, error: "Belum ada key tersimpan" }, { status: 400 });
    }
    try {
      token = decrypt(u.crmApiKey);
    } catch {
      return NextResponse.json({ valid: false, error: "Gagal decrypt key tersimpan" }, { status: 500 });
    }
  }

  const url = new URL(smartjmpBaseUrl() + SMARTJMP_ENDPOINTS.CRM_ACCOUNT_LOOKUP);
  url.searchParams.set("lookup_by_phone_n8n", "iya");
  url.searchParams.set("phone", "628000000000"); // MSISDN valid tapi mustahil ada

  try {
    const resp = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(CRM_CONFIG.ACCOUNT_LOOKUP_TIMEOUT_MS),
    });
    const text = await resp.text();
    if (resp.status === 401 || resp.status === 403 || /unauthor|invalid.?token|forbidden/i.test(text)) {
      return NextResponse.json({ valid: false, reason: `HTTP ${resp.status}` });
    }
    if (resp.ok) return NextResponse.json({ valid: true });
    return NextResponse.json({ valid: false, reason: `HTTP ${resp.status}` });
  } catch (err) {
    return NextResponse.json({
      valid: false,
      reason: err instanceof Error ? err.message : "NETWORK_ERROR",
      hint: "Tidak bisa konek ke server CRM",
    });
  }
}
