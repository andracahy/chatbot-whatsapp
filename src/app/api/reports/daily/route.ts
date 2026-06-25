import { NextResponse } from "next/server";
import { generateDailyReport, resolveBotIdByName } from "@/lib/reports/daily-report";

export const runtime = "nodejs";

// GET /api/reports/daily — export laporan chat harian untuk N8N/external.
// Auth: API Key (CRON_API_KEY) via header `X-API-Key` ATAU query `?apiKey=`.
// Query: date=YYYY-MM-DD (default hari ini WIB), botId ATAU botName (opsional).
//   botName = case-insensitive & toleran spasi, mis. ?botName=sales bandung.
//   botId lebih spesifik → menang bila keduanya dikirim.
// Response: array polos DailyReportRow[] (kompatibel N8N Spreadsheet node) —
// service menghitung `meta` tapi route sengaja hanya kirim `data`.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const expected = process.env.CRON_API_KEY;
  if (!expected) {
    return NextResponse.json({ error: "API key belum dikonfigurasi" }, { status: 500 });
  }
  const apiKey = req.headers.get("x-api-key") ?? url.searchParams.get("apiKey");
  if (apiKey !== expected) {
    return NextResponse.json({ error: "API key tidak valid" }, { status: 401 });
  }

  const date = url.searchParams.get("date") ?? undefined;
  let botId = url.searchParams.get("botId") ?? undefined;
  const botName = url.searchParams.get("botName") ?? undefined;

  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "Format tanggal tidak valid (YYYY-MM-DD)" }, { status: 400 });
  }
  if (botId && !/^[a-z0-9]{20,40}$/i.test(botId)) {
    return NextResponse.json({ error: "Format botId tidak valid" }, { status: 400 });
  }

  // Resolusi botName → botId bila botId tak diberikan (botId lebih spesifik → menang).
  if (!botId && botName) {
    const resolved = await resolveBotIdByName(botName);
    if ("error" in resolved) {
      return NextResponse.json(
        { error: resolved.error, candidates: resolved.candidates },
        { status: resolved.status },
      );
    }
    botId = resolved.botId;
  }

  try {
    const result = await generateDailyReport(date, botId);
    return NextResponse.json(result.data); // array polos
  } catch {
    return NextResponse.json({ error: "Gagal generate laporan harian" }, { status: 500 });
  }
}
