import type { ResolvedAiConfig } from "@/lib/ai/types";
import { getAiService } from "@/lib/ai/ai-service";
import { classifyIntent, type Intent } from "@/lib/ai/intent";

// Klasifikasi hybrid: rule-based dulu (gratis). Bila AI_CLASSIFY_ENABLED dan
// rule kurang yakin, panggil AI (structured output). Tidak menggandakan
// latency pada kasus umum (keyword kuat → skip AI).

export interface Classification {
  intent: Intent;
  confidence: number; // 0..1
  needsHuman: boolean;
  temperature: number;
  source: "rule" | "ai" | "ai_fallback_rule";
  model?: string;
  latencyMs: number;
}

const THRESHOLD = Number(process.env.AI_CLASSIFY_THRESHOLD) || 0.75;

// Rule confidence: GENERAL (fall-through) rendah, intent spesifik tinggi.
function ruleConfidence(intent: Intent): number {
  return intent === "GENERAL" ? 0.4 : 0.85;
}

const INSTRUCTION = `Klasifikasikan intent pesan customer ke salah satu: GREETING, TECHNICAL, GENERAL.
needsHuman=true HANYA bila user eksplisit minta bicara dengan manusia/admin/CS.
Bentuk JSON: {"intent":"TECHNICAL","confidence":0.0,"needsHuman":false}`;

const TEMP: Record<Intent, number> = {
  TECHNICAL: 0.2,
  GREETING: 0.5,
  GENERAL: 0.6,
};

export async function classifyHybrid(args: {
  config: ResolvedAiConfig;
  text: string;
}): Promise<Classification> {
  const startedAt = Date.now();
  const rule = classifyIntent(args.text);
  const ruleConf = ruleConfidence(rule.intent);

  const aiEnabled = process.env.AI_CLASSIFY_ENABLED === "true";
  if (!aiEnabled || ruleConf >= THRESHOLD) {
    return {
      intent: rule.intent,
      confidence: ruleConf,
      needsHuman: rule.needsHuman,
      temperature: rule.temperature,
      source: "rule",
      latencyMs: Date.now() - startedAt,
    };
  }

  // Rule ragu → minta AI.
  const ai = await getAiService().generateStructured<{
    intent: Intent;
    confidence: number;
    needsHuman: boolean;
  }>({ config: args.config, instruction: INSTRUCTION, incomingText: args.text });

  if (!ai || !TEMP[ai.intent]) {
    return {
      intent: rule.intent,
      confidence: ruleConf,
      needsHuman: rule.needsHuman,
      temperature: rule.temperature,
      source: "ai_fallback_rule",
      latencyMs: Date.now() - startedAt,
    };
  }

  return {
    intent: ai.intent,
    confidence: Math.max(0, Math.min(1, ai.confidence ?? 0.6)),
    needsHuman: rule.needsHuman || Boolean(ai.needsHuman), // rule = sinyal keras
    temperature: TEMP[ai.intent],
    source: "ai",
    model: args.config.model,
    latencyMs: Date.now() - startedAt,
  };
}
