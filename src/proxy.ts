import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

// Proteksi route dashboard. Verifikasi JWT inline (jose) supaya middleware
// tetap ringan dan tidak menarik dependency Node-only (bcrypt) ke edge.
const SESSION_COOKIE = "wabot_session";

async function isValid(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const secret = process.env.AUTH_SECRET;
  if (!secret) return false;
  try {
    await jwtVerify(token, new TextEncoder().encode(secret));
    return true;
  } catch {
    return false;
  }
}

export async function proxy(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const ok = await isValid(token);
  const { pathname } = req.nextUrl;

  if (pathname === "/login") {
    return ok
      ? NextResponse.redirect(new URL("/dashboard", req.url))
      : NextResponse.next();
  }

  // Selain /login (mis. /dashboard) butuh sesi valid.
  if (!ok) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/login"],
};
