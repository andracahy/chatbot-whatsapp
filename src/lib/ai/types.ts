// Layer 0 — kontrak provider AI. Semua provider (OpenWebUI, nanti Anthropic/
// OpenAI) mengimplementasi interface ini supaya bisa di-swap tanpa ubah caller.

export type AiRole = "system" | "user" | "assistant";

export interface AiMessage {
  role: AiRole;
  content: string;
}

export interface AiGenerateParams {
  messages: AiMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface AiUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface AiResult {
  content: string;
  model: string;
  usage?: AiUsage;
}

export interface AiProvider {
  /** Nama provider, mis. "openwebui" */
  readonly name: string;
  /** Generate satu balasan (non-streaming untuk MVP). */
  generate(params: AiGenerateParams): Promise<AiResult>;
  /** Daftar model yang tersedia di provider. */
  listModels(): Promise<string[]>;
  /** Embedding (opsional, untuk RAG L2). Return 1 vektor per teks. */
  embed?(texts: string[], model?: string): Promise<number[][]>;
}

// Config AI efektif per-bot setelah merge env default + override DB.
export interface ResolvedAiConfig {
  enabled: boolean;
  provider: string;
  /** Provider cadangan, dicoba berurutan jika provider utama gagal. */
  fallbackProviders: string[];
  model: string;
  systemPrompt: string;
  temperature: number;
}
