import { requirePageAccess } from "@/lib/session";
import DashboardLiveClient from "@/components/dashboard-live-client";

export const dynamic = "force-dynamic";

// Halaman utama = monitoring SLA live.
export default async function DashboardPage() {
  await requirePageAccess("dashboard");
  return <DashboardLiveClient />;
}
