import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import ProfileClient from "@/components/profile-client";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return (
    <ProfileClient
      user={{
        username: user.username,
        displayName: user.displayName,
        role: user.role,
      }}
    />
  );
}
