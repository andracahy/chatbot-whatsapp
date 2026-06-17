import type { BotRole, BotStatus } from "@prisma/client";

// DTO bot yang dikirim ke client (subset aman, tanpa session/keys).
export interface BotView {
  id: string;
  name: string;
  role: BotRole;
  phoneNumber: string | null;
  status: BotStatus;
  createdAt: string;
}

export const ROLE_LABELS: Record<BotRole, string> = {
  SALES: "Sales",
  SUPPORT: "Support",
  ADMIN: "Admin",
  SALES_INTERNAL: "Sales Internal",
};

export const STATUS_LABELS: Record<BotStatus, string> = {
  DISCONNECTED: "Terputus",
  CONNECTING: "Menghubungkan",
  QR: "Menunggu Scan",
  CONNECTED: "Terhubung",
  LOGGED_OUT: "Logout",
};
