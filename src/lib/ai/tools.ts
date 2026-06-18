import { Prisma, type User } from "@prisma/client";
import { prisma } from "@/lib/db";

// L3 (pragmatis) — "agent surface" tanpa MCP penuh: aksi AI didaftarkan sebagai
// tool berizin (RBAC) + tiap pemicu dicatat ke AiActionLog (audit). Fondasi bila
// nanti naik ke MCP/tool-calling sungguhan.

export interface AiTool {
  action: string;
  label: string;
  requires: (user: User) => boolean; // predikat RBAC
}

export const AI_TOOLS: Record<string, AiTool> = {
  // izin per-percakapan dijaga di route via botIdFilterFor (RBAC bot).
  score: { action: "score", label: "Nilai percakapan", requires: () => true },
  "score.batch": { action: "score.batch", label: "Skor batch", requires: (u) => u.role === "ADMIN" },
  "insights.run": { action: "insights.run", label: "Deteksi insight", requires: (u) => u.role === "ADMIN" },
};

export async function logAiAction(input: {
  action: string;
  actorType?: "USER" | "CRON" | "SYSTEM";
  actorId?: string | null;
  subjectId?: string | null;
  meta?: Record<string, unknown>;
}): Promise<void> {
  await prisma.aiActionLog
    .create({
      data: {
        action: input.action,
        actorType: input.actorType ?? "SYSTEM",
        actorId: input.actorId ?? null,
        subjectId: input.subjectId ?? null,
        meta: (input.meta as Prisma.InputJsonValue) ?? undefined,
      },
    })
    .catch(() => undefined); // audit tak boleh menggagalkan aksi utama
}
