import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, unauthorized } from "@/lib/session";
import { encrypt } from "@/lib/crypto";

// Set/hapus API key CRM SmartJMP milik user yang sedang login.
// Disimpan terenkripsi (lib/crypto). Tidak pernah dikembalikan ke client —
// hanya flag hasCrmApiKey via GET /api/auth/me.

export async function PUT(req: Request) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const body = (await req.json().catch(() => null)) as { apiKey?: unknown } | null;
  const apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
  if (!apiKey) {
    return NextResponse.json({ error: "apiKey wajib diisi" }, { status: 400 });
  }
  if (apiKey.length > 1024) {
    return NextResponse.json({ error: "apiKey terlalu panjang (max 1024)" }, { status: 400 });
  }

  let ciphertext: string;
  try {
    ciphertext = encrypt(apiKey);
  } catch {
    // ENCRYPTION_SECRET belum diisi / tidak valid → config server.
    return NextResponse.json(
      { error: "Server belum siap mengenkripsi key (ENCRYPTION_SECRET)" },
      { status: 500 },
    );
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { crmApiKey: ciphertext, crmApiKeyUpdatedAt: new Date() },
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) return unauthorized();
  await prisma.user.update({
    where: { id: user.id },
    data: { crmApiKey: null, crmApiKeyUpdatedAt: null },
  });
  return NextResponse.json({ ok: true });
}
