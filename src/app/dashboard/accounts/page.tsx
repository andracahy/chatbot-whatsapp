import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import AccountsClient from "@/components/accounts-client";

export const dynamic = "force-dynamic";

export default async function AccountsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/dashboard");

  const bots = await prisma.bot.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true },
  });
  return <AccountsClient bots={bots} currentUserId={user.id} />;
}
