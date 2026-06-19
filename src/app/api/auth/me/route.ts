import { NextResponse } from "next/server";
import { getSessionUser, unauthorized } from "@/lib/session";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return unauthorized();
  return NextResponse.json({
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      allBotsAccess: user.allBotsAccess,
      allowedBots: user.allowedBots,
      allPagesAccess: user.allPagesAccess,
      allowedPages: user.allowedPages,
      hasCrmApiKey: !!user.crmApiKey,
      crmApiKeyUpdatedAt: user.crmApiKeyUpdatedAt,
    },
  });
}
