import { NextResponse } from "next/server";
import { z } from "zod";
import { getBotManager } from "@/lib/baileys/bot-manager";
import { resolveBotIdByName } from "@/lib/reports/daily-report";
import { nationalSignificant } from "@/lib/phone";

export const runtime = "nodejs";

// POST /api/messages/send — kirim pesan WA dari integrasi eksternal (N8N).
// Auth: API Key (CRON_API_KEY) via header `X-API-Key` ATAU query `?apiKey=`.
// Body: { bot ATAU botId, nomor, pesan }.
//   - bot     = nama bot (case-insensitive); botId lebih spesifik → menang.
//   - nomor   = toleran 0.../62.../+62 (dinormalisasi ke 62...).
//   - pesan   = teks (1..4096).
// Pesan dihitung sebagai Bot Reply (asOperator=false), bukan Takeover.
const schema = z.object({
  bot: z.string().trim().min(1).optional(),
  botId: z.string().trim().optional(),
  nomor: z.string().trim().min(1),
  pesan: z.string().min(1).max(4096),
});

export async function POST(req: Request) {
  const url = new URL(req.url);
  const expected = process.env.CRON_API_KEY;
  if (!expected) {
    return NextResponse.json({ error: "API key belum dikonfigurasi" }, { status: 500 });
  }
  const apiKey = req.headers.get("x-api-key") ?? url.searchParams.get("apiKey");
  if (apiKey !== expected) {
    return NextResponse.json({ error: "API key tidak valid" }, { status: 401 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Body tidak valid (butuh bot/botId, nomor, pesan)" },
      { status: 400 },
    );
  }
  const { bot, nomor, pesan } = parsed.data;
  let { botId } = parsed.data;

  if (!botId && !bot) {
    return NextResponse.json({ error: "Wajib kirim bot atau botId" }, { status: 400 });
  }

  // Resolusi bot: botId lebih spesifik → menang bila keduanya dikirim.
  if (!botId && bot) {
    const resolved = await resolveBotIdByName(bot);
    if ("error" in resolved) {
      return NextResponse.json(
        { error: resolved.error, candidates: resolved.candidates },
        { status: resolved.status },
      );
    }
    botId = resolved.botId;
  }

  if (!getBotManager().isOnline(botId!)) {
    return NextResponse.json({ error: "Bot tidak online" }, { status: 503 });
  }

  // Normalisasi nomor → 62... (kode negara Indonesia).
  const nsn = nationalSignificant(nomor);
  if (!nsn) {
    return NextResponse.json({ error: "Nomor tidak valid" }, { status: 400 });
  }
  const phone = `62${nsn}`;

  try {
    const jid = await getBotManager().checkOnWhatsApp(botId!, phone);
    if (!jid) {
      return NextResponse.json(
        { error: `Nomor ${phone} tidak terdaftar di WhatsApp` },
        { status: 404 },
      );
    }
    // asOperator=false → dihitung sebagai Bot Reply di laporan, bukan Takeover.
    await getBotManager().sendText(botId!, jid, pesan, { asOperator: false });
    return NextResponse.json({ ok: true, botId, jid });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mengirim" },
      { status: 502 },
    );
  }
}
