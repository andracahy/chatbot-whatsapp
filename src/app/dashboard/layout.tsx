import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { DashboardShell } from "@/components/sidebar";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <DashboardShell
      isAdmin={user.role === "ADMIN"}
      allPagesAccess={user.allPagesAccess}
      allowedPages={user.allowedPages}
      user={{ username: user.username, displayName: user.displayName, role: user.role }}
    >
      {children}
    </DashboardShell>
  );
}
