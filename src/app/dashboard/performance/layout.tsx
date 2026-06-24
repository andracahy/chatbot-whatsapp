import { Suspense } from "react";
import { requirePageAccess } from "@/lib/session";
import { PerfTabs } from "@/components/perf/perf-tabs";

export const dynamic = "force-dynamic";

export default async function PerformanceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageAccess("performance");
  return (
    <div className="mx-auto max-w-[1600px] px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">Performa</h1>
      <p className="mt-1 text-sm text-muted">
        Analitik kualitas & kecepatan balasan manusia.
      </p>
      <Suspense>
        <PerfTabs />
      </Suspense>
      <div className="mt-6">
        <Suspense>{children}</Suspense>
      </div>
    </div>
  );
}
