import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import SettingsClient from "@/components/settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/dashboard");

  const bots = await prisma.bot.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true },
  });
  return <SettingsClient bots={bots} />;
}
