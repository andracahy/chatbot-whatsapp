"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/dashboard/performance/leaderboard", label: "Peringkat", match: ["/dashboard/performance/leaderboard", "/dashboard/performance/agents"] },
  { href: "/dashboard/performance/funnel", label: "Funnel & Outcomes", match: ["/dashboard/performance/funnel"] },
  { href: "/dashboard/performance/transcripts", label: "Transkrip", match: ["/dashboard/performance/transcripts"] },
  { href: "/dashboard/performance/reply-report", label: "Laporan Balasan", match: ["/dashboard/performance/reply-report"] },
];

export function PerfTabs() {
  const pathname = usePathname();
  return (
    <div className="mt-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
      {TABS.map((t) => {
        const active = t.match.some((m) => pathname.startsWith(m));
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition ${
              active ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
