import { requirePageAccess } from "@/lib/session";
import ExportCallClient from "@/components/export-call-client";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requirePageAccess("export-call");
  return <ExportCallClient />;
}
