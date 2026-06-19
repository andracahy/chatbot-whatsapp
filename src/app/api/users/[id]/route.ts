import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getAdminUser, forbidden } from "@/lib/session";
import { hashPassword } from "@/lib/auth";

const patchSchema = z.object({
  username: z.string().min(3).max(40).optional(),
  displayName: z.string().max(60).nullable().optional(),
  password: z.string().min(6).max(100).optional(),
  role: z.enum(["ADMIN", "OPERATOR"]).optional(),
  isActive: z.boolean().optional(),
  allBotsAccess: z.boolean().optional(),
  allowedBots: z.array(z.string()).optional(),
  allPagesAccess: z.boolean().optional(),
  allowedPages: z.array(z.string()).optional(),
});

const safeSelect = {
  id: true,
  username: true,
  displayName: true,
  role: true,
  isActive: true,
  allBotsAccess: true,
  allowedBots: true,
  allPagesAccess: true,
  allowedPages: true,
  lastLoginAt: true,
  createdAt: true,
} as const;

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await getAdminUser();
  if (!admin) return forbidden();
  const { id } = await params;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }
  // Cegah admin menonaktifkan/menurunkan dirinya sendiri (kunci diri).
  if (id === admin.id && (parsed.data.isActive === false || parsed.data.role === "OPERATOR")) {
    return NextResponse.json(
      { error: "Tidak bisa mengubah role/status akun sendiri" },
      { status: 400 },
    );
  }

  // Username unik: tolak jika sudah dipakai user lain.
  if (parsed.data.username) {
    const taken = await prisma.user.findUnique({
      where: { username: parsed.data.username },
    });
    if (taken && taken.id !== id) {
      return NextResponse.json(
        { error: "Username sudah dipakai" },
        { status: 409 },
      );
    }
  }

  const { password, ...rest } = parsed.data;
  const user = await prisma.user
    .update({
      where: { id },
      data: {
        ...rest,
        ...(password ? { passwordHash: await hashPassword(password) } : {}),
      },
      select: safeSelect,
    })
    .catch(() => null);

  if (!user) {
    return NextResponse.json({ error: "User tidak ditemukan" }, { status: 404 });
  }
  return NextResponse.json({ user });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await getAdminUser();
  if (!admin) return forbidden();
  const { id } = await params;
  if (id === admin.id) {
    return NextResponse.json(
      { error: "Tidak bisa menghapus akun sendiri" },
      { status: 400 },
    );
  }
  await prisma.user.delete({ where: { id } }).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
