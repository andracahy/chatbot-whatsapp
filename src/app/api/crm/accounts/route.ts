import { NextResponse } from "next/server";
import { getSessionUserId, unauthorized } from "@/lib/session";
import {
  CRM_CONFIG,
  SMARTJMP_ENDPOINTS,
  parseAccountListResponse,
  smartjmpBaseUrl,
} from "@/lib/crm/config";

// Proxy dropdown "Account Tujuan" ke SmartJMP (search realtime). Return [{id,text}].
export async function GET(req: Request) {
  if (!(await getSessionUserId())) return unauthorized();

  const search = (new URL(req.url).searchParams.get("search") || "").trim();
  const orgCode = process.env.CRM_ORGANISASI_KODE || "";

  try {
    const resp = await fetch(
      `${smartjmpBaseUrl()}${SMARTJMP_ENDPOINTS.CRM_ACCOUNT_LIST}?organisasi=${encodeURIComponent(orgCode)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ searchTerm: search }).toString(),
        signal: AbortSignal.timeout(CRM_CONFIG.ACCOUNT_LOOKUP_TIMEOUT_MS),
      },
    );
    const raw = await resp.text();
    return NextResponse.json({ accounts: parseAccountListResponse(raw) });
  } catch {
    return NextResponse.json({ accounts: [] });
  }
}
