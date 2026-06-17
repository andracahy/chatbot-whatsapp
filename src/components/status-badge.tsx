import type { BotStatus } from "@prisma/client";
import { STATUS_LABELS } from "@/lib/types";

const STYLES: Record<BotStatus, string> = {
  CONNECTED: "bg-emerald-100 text-emerald-700",
  QR: "bg-amber-100 text-amber-700",
  CONNECTING: "bg-blue-100 text-blue-700",
  DISCONNECTED: "bg-zinc-100 text-zinc-600",
  LOGGED_OUT: "bg-red-100 text-red-700",
};

export function StatusBadge({ status }: { status: BotStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${STYLES[status]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {STATUS_LABELS[status]}
    </span>
  );
}
