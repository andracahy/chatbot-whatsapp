import type { BotStatus } from "@prisma/client";
import { STATUS_LABELS } from "@/lib/types";

const STYLES: Record<BotStatus, string> = {
  CONNECTED: "bg-brand-soft text-brand ring-brand/20",
  QR: "bg-warn-soft text-warn ring-warn/20",
  CONNECTING: "bg-info-soft text-info ring-info/20",
  DISCONNECTED: "bg-surface-2 text-muted ring-line",
  LOGGED_OUT: "bg-danger-soft text-danger ring-danger/20",
  ERROR: "bg-danger-soft text-danger ring-danger/30",
};

export function StatusBadge({ status }: { status: BotStatus }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${STYLES[status]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {STATUS_LABELS[status]}
    </span>
  );
}
