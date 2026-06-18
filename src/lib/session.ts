import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import type { User } from "@prisma/client";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { prisma } from "@/lib/db";

// Helper sesi untuk route handler & server component.
export async function getSessionUserId(): Promise<string | null> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

// Muat user lengkap dari DB (izin dibaca per-request agar perubahan langsung
// berlaku tanpa login ulang). Return null bila sesi invalid / user nonaktif.
export async function getSessionUser(): Promise<User | null> {
  const id = await getSessionUserId();
  if (!id) return null;
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user || !user.isActive) return null;
  return user;
}

/** Pastikan user adalah admin. Return user admin atau null. */
export async function getAdminUser(): Promise<User | null> {
  const user = await getSessionUser();
  return user?.role === "ADMIN" ? user : null;
}

/** Bot yang boleh diakses user. Admin/allBotsAccess = null (semua). */
export function botFilterFor(user: User): { id: { in: string[] } } | undefined {
  if (user.role === "ADMIN" || user.allBotsAccess) return undefined;
  return { id: { in: user.allowedBots } };
}

/** Filter untuk kolom botId (mis. Conversation, ResponseMetric). */
export function botIdFilterFor(user: User): { in: string[] } | undefined {
  if (user.role === "ADMIN" || user.allBotsAccess) return undefined;
  return { in: user.allowedBots };
}

/** Operator boleh akses halaman? allowedPages kosong = semua (fail-open). */
export function canAccessPage(user: User, page: string): boolean {
  if (user.role === "ADMIN") return true;
  if (user.allowedPages.length === 0) return true;
  return user.allowedPages.includes(page);
}

/** Guard server component: redirect bila tak punya akses halaman. */
export async function requirePageAccess(page: string): Promise<User> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!canAccessPage(user, page)) redirect("/dashboard");
  return user;
}

export function unauthorized(): NextResponse {
  return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
}

export function forbidden(): NextResponse {
  return NextResponse.json({ error: "Akses ditolak" }, { status: 403 });
}
