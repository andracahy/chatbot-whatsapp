import { prisma } from "@/lib/db";

// Prompt PERSONA/rubrik penilaian per-role (editable admin via ScoringPrompt).
// Kontrak OUTPUT JSON dipegang terpisah di scorer (tak editable) agar parser stabil.

export const DEFAULT_ROLE_PROMPT: Record<string, string> = {
  SALES:
    "Anda QA layanan chat tim SALES CCTV. Nilai mutu balasan agen: seberapa membantu, jelas, sopan, dan menuntaskan kebutuhan calon pembeli (termasuk menggiring ke penawaran/closing yang wajar).",
  SUPPORT:
    "Anda QA layanan chat tim SUPPORT CCTV. Nilai mutu balasan agen: empati, kejelasan solusi, kesopanan, dan apakah keluhan/pertanyaan pelanggan benar-benar terselesaikan.",
  ADMIN:
    "Anda QA layanan chat tim ADMIN. Nilai mutu balasan: keramahan, kejelasan, kesopanan, dan ketuntasan menangani urusan administratif pelanggan.",
  SALES_INTERNAL:
    "Anda QA layanan chat internal. Nilai mutu komunikasi: membantu, jelas, sopan, tuntas.",
};

export function defaultRolePrompt(role: string): string {
  return DEFAULT_ROLE_PROMPT[role] ?? DEFAULT_ROLE_PROMPT.SALES;
}

/** Prompt persona aktif untuk role (DB override → default kode). version 0 = default. */
export async function getScoringPrompt(role: string): Promise<{ text: string; version: number }> {
  const row = await prisma.scoringPrompt
    .findUnique({ where: { role: role as never } })
    .catch(() => null);
  if (row) return { text: row.systemPrompt, version: row.version };
  return { text: defaultRolePrompt(role), version: 0 };
}
