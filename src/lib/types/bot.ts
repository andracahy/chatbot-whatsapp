import type { Bot, BotAiConfig, BotRole, BotStatus } from "@prisma/client";

// Jam kerja (lihat lib/ai/working-hours.ts). Disimpan di Bot.workingHours.
export interface DayScheduleConfig {
  open: string; // "HH:MM"
  close: string; // "HH:MM"
}
export interface WorkingHoursConfig {
  enabled: boolean;
  timezone?: string;
  days?: Record<string, DayScheduleConfig | null>;
  closedMessage?: string;
}

export interface BotAiView {
  enabled: boolean;
  provider: string;
  model: string | null;
  systemPrompt: string | null;
}

// DTO bot yang dikirim ke client (subset aman, tanpa session/keys).
export interface BotView {
  id: string;
  name: string;
  role: BotRole;
  phoneNumber: string | null;
  status: BotStatus;
  groupMentionEnabled: boolean;
  workingHours: WorkingHoursConfig | null;
  ai: BotAiView;
  // Observability koneksi (halaman manajemen bot).
  lastConnectedAt: string | null;
  lastError: string | null;
  lastDisconnectReason: string | null;
  reconnectAttempts: number;
  createdAt: string;
}

const DEFAULT_AI: BotAiView = {
  enabled: false,
  provider: "openwebui",
  model: null,
  systemPrompt: null,
};

export function toBotView(
  bot: Bot & { aiConfig?: BotAiConfig | null },
): BotView {
  return {
    id: bot.id,
    name: bot.name,
    role: bot.role,
    phoneNumber: bot.phoneNumber,
    status: bot.status,
    groupMentionEnabled: bot.groupMentionEnabled,
    workingHours: (bot.workingHours as WorkingHoursConfig | null) ?? null,
    ai: bot.aiConfig
      ? {
          enabled: bot.aiConfig.enabled,
          provider: bot.aiConfig.provider,
          model: bot.aiConfig.model,
          systemPrompt: bot.aiConfig.systemPrompt,
        }
      : DEFAULT_AI,
    lastConnectedAt: bot.lastConnectedAt?.toISOString() ?? null,
    lastError: bot.lastError,
    lastDisconnectReason: bot.lastDisconnectReason,
    reconnectAttempts: bot.reconnectAttempts,
    createdAt: bot.createdAt.toISOString(),
  };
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
  ERROR: "Bermasalah",
};
