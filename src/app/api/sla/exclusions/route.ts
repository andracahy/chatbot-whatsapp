import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionUser, getAdminUser, unauthorized, forbidden } from "@/lib/session";
import { normalizeIdentifier } from "@/lib/ai/access-control";
import { invalidateSlaExclusions } from "@/lib/sla/tracker";

const createSchema = z.object({
  identifier: z.string().min(3),
  scope: z.enum(["GLOBAL", "PER_BOT"]).default("GLOBAL"),
  botId: z.string().nullable().optional(),
  label: z.string().max(120).optional(),
});

export async function GET() {
  if (!(await getSessionUser())) return unauthorized();
  const exclusions = await prisma.slaExclusion.findMany({
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ exclusions });
}

export async function POST(req: Request) {
  if (!(await getAdminUser())) return forbidden();
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }
  if (parsed.data.scope === "PER_BOT" && !parsed.data.botId) {
    return NextResponse.json({ error: "botId wajib untuk PER_BOT" }, { status: 400 });
  }
  const identifier = normalizeIdentifier(parsed.data.identifier);
  const botId = parsed.data.scope === "PER_BOT" ? parsed.data.botId! : null;

  // Idempoten: jangan buat duplikat untuk (identifier, scope, botId) yang sama —
  // mis. klik "Abaikan" dua kali atau nomor sudah ada. Unique constraint Postgres
  // tak dipakai karena botId NULL (GLOBAL) dianggap distinct → cek manual.
  const existing = await prisma.slaExclusion.findFirst({
    where: { identifier, scope: parsed.data.scope, botId },
  });
  if (existing) {
    return NextResponse.json({ exclusion: existing }, { status: 200 });
  }

  const exclusion = await prisma.slaExclusion.create({
    data: { identifier, scope: parsed.data.scope, botId, label: parsed.data.label },
  });
  invalidateSlaExclusions();
  return NextResponse.json({ exclusion }, { status: 201 });
}
