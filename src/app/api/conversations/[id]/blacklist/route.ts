import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import {
  conversationIdentifiers,
  conversationBlockScope,
  normalizeIdentifier,
} from "@/lib/ai/access-control";

// Blokir / lepas blokir AI untuk satu percakapan (shortcut dari header chat).
// Memakai model AccessControl — TIDAK ada sistem blacklist terpisah, jadi entri ini
// juga muncul & terkelola di halaman blacklist admin. Chat DIRECT saja.
//   - scope GLOBAL  → semua bot berhenti membalas nomor ini (botId null).
//   - scope PER_BOT → hanya bot percakapan ini.

const postSchema = z.object({ scope: z.enum(["GLOBAL", "PER_BOT"]) });

async function loadConv(id: string) {
  return prisma.conversation.findUnique({
    where: { id },
    select: {
      id: true,
      botId: true,
      type: true,
      remoteJid: true,
      phoneNumber: true,
      name: true,
    },
  });
}

// Blokir dengan scope tertentu — bersifat "pindah scope" (radio), bukan tumpuk:
// memilih satu scope MENGHAPUS scope lawan untuk nomor ini agar pilihan di menu
// benar-benar berlaku (mis. dari "Semua bot" pindah ke "Hanya bot ini").
//   - GLOBAL  → hapus semua entri PER_BOT nomor ini (global sudah mencakup).
//   - PER_BOT → hapus entri GLOBAL nomor ini (user sengaja batasi ke 1 bot).
// Scope efektif dikembalikan (GLOBAL menang bila masih ada).
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;

  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Scope tidak valid" }, { status: 400 });
  }
  const { scope } = parsed.data;

  const conv = await loadConv(id);
  if (!conv) {
    return NextResponse.json(
      { error: "Percakapan tidak ditemukan" },
      { status: 404 },
    );
  }
  if (conv.type !== "DIRECT") {
    return NextResponse.json(
      { error: "Blacklist hanya untuk chat pribadi" },
      { status: 400 },
    );
  }

  const identifiers = conversationIdentifiers(conv);
  if (identifiers.length === 0) {
    return NextResponse.json(
      { error: "Nomor tidak dapat dikenali" },
      { status: 400 },
    );
  }

  const botId = scope === "PER_BOT" ? conv.botId : null;

  // Pindah scope: hapus scope lawan untuk nomor ini agar pilihan menu berlaku.
  await prisma.accessControl.deleteMany({
    where: {
      identifier: { in: identifiers },
      scope: scope === "GLOBAL" ? "PER_BOT" : "GLOBAL",
    },
  });

  const existing = await prisma.accessControl.findMany({
    where: { scope, botId, identifier: { in: identifiers } },
    select: { identifier: true },
  });
  const have = new Set(existing.map((e) => e.identifier));
  const toCreate = identifiers.filter((idn) => !have.has(idn));
  if (toCreate.length > 0) {
    // note = PN ternormalisasi → kunci penggabungan entri LID+PN di halaman
    // settings (unik per nomor, sekaligus jadi label nomor asli yang dikenali).
    // Fallback ke nama bila PN belum ter-resolve.
    const pn = conv.phoneNumber ? normalizeIdentifier(conv.phoneNumber) : "";
    const note = pn || conv.name || null;
    await prisma.accessControl.createMany({
      data: toCreate.map((identifier) => ({ identifier, scope, botId, note })),
    });
  }

  const effective = await conversationBlockScope(conv);
  return NextResponse.json({ blocked: effective !== null, scope: effective });
}

// Lepas blokir penuh: hapus entri GLOBAL maupun PER_BOT (bot ini) untuk nomor ini.
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;

  const conv = await loadConv(id);
  if (!conv) {
    return NextResponse.json(
      { error: "Percakapan tidak ditemukan" },
      { status: 404 },
    );
  }

  const identifiers = conversationIdentifiers(conv);
  if (identifiers.length > 0) {
    await prisma.accessControl.deleteMany({
      where: {
        identifier: { in: identifiers },
        OR: [{ scope: "GLOBAL" }, { scope: "PER_BOT", botId: conv.botId }],
      },
    });
  }

  const effective = await conversationBlockScope(conv);
  return NextResponse.json({ blocked: effective !== null, scope: effective });
}
