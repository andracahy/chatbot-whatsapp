import { NextResponse } from "next/server";
import type { BotRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getAdminUser, forbidden } from "@/lib/session";

const ROLES = ["SALES", "SUPPORT", "ADMIN", "SALES_INTERNAL"] as const;

// Riwayat versi prompt penilaian per-role (admin) → untuk rollback + audit.
export async function GET(req: Request) {
  if (!(await getAdminUser())) return forbidden();
  const role = new URL(req.url).searchParams.get("role") || "SALES";
  if (!(ROLES as readonly string[]).includes(role)) {
    return NextResponse.json({ error: "Role tidak valid" }, { status: 400 });
  }
  const rows = await prisma.scoringPromptVersion
    .findMany({
      where: { role: role as BotRole },
      orderBy: { version: "desc" },
      take: 50,
      select: { version: true, systemPrompt: true, updatedBy: true, createdAt: true },
    })
    .catch(() => []);
  return NextResponse.json({
    role,
    versions: rows.map((r) => ({
      version: r.version,
      systemPrompt: r.systemPrompt,
      updatedBy: r.updatedBy,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}

// Hapus satu versi dari riwayat. Tak boleh hapus versi yang sedang AKTIF (pointer).
export async function DELETE(req: Request) {
  if (!(await getAdminUser())) return forbidden();
  const url = new URL(req.url);
  const role = url.searchParams.get("role") || "";
  const version = Number(url.searchParams.get("version"));
  if (!(ROLES as readonly string[]).includes(role) || !Number.isInteger(version) || version < 1) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }
  const active = await prisma.scoringPrompt
    .findUnique({ where: { role: role as BotRole }, select: { version: true } })
    .catch(() => null);
  if (active?.version === version) {
    return NextResponse.json({ error: "Tak bisa hapus versi yang sedang aktif" }, { status: 409 });
  }
  await prisma.scoringPromptVersion.deleteMany({ where: { role: role as BotRole, version } });
  return NextResponse.json({ ok: true });
}
