import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getAdminUser, forbidden } from "@/lib/session";
import { hashPassword } from "@/lib/auth";

const createSchema = z.object({
  username: z.string().min(3).max(40),
  password: z.string().min(6).max(100),
  displayName: z.string().max(60).optional(),
  role: z.enum(["ADMIN", "OPERATOR"]).default("OPERATOR"),
  allBotsAccess: z.boolean().default(false),
  allowedBots: z.array(z.string()).default([]),
  allPagesAccess: z.boolean().default(true),
  allowedPages: z.array(z.string()).default([]),
});

// Pilih field aman (tanpa passwordHash) untuk response.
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

export async function GET() {
  if (!(await getAdminUser())) return forbidden();
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: safeSelect,
  });
  return NextResponse.json({ users });
}

export async function POST(req: Request) {
  if (!(await getAdminUser())) return forbidden();

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }
  const { password, ...rest } = parsed.data;

  const exists = await prisma.user.findUnique({
    where: { username: rest.username },
  });
  if (exists) {
    return NextResponse.json(
      { error: "Username sudah dipakai" },
      { status: 409 },
    );
  }

  const user = await prisma.user.create({
    data: { ...rest, passwordHash: await hashPassword(password) },
    select: safeSelect,
  });
  return NextResponse.json({ user }, { status: 201 });
}
