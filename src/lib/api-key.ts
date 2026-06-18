import { NextResponse } from "next/server";

// Auth via API key untuk endpoint yang dipanggil scheduler eksternal (cron).
// Fail-closed: bila CRON_API_KEY belum diset, tolak.
export function checkApiKey(req: Request): boolean {
  const expected = process.env.CRON_API_KEY;
  if (!expected) return false;
  return req.headers.get("x-api-key") === expected;
}

export function apiKeyUnauthorized(): NextResponse {
  return NextResponse.json({ error: "API key tidak valid" }, { status: 401 });
}
