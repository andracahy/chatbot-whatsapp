import type {
  AiMessage,
  AiProvider,
  AiResult,
  ResolvedAiConfig,
} from "@/lib/ai/types";
import { OpenWebUIProvider } from "@/lib/ai/providers/openwebui";
import { fenceUntrustedText, scrubOutput } from "@/lib/ai/security";

// Layer 0 — AiService: SATU facade tipis, choke point untuk semua panggilan AI.
// Caller (handler pesan WA, fitur lain) TIDAK pernah panggil provider langsung.
// Keuntungan: ganti provider, tambah RAG (L2), security (L4) cukup di sini.

const DEFAULT_SYSTEM_PROMPT =
  "Kamu adalah asisten WhatsApp yang ramah, ringkas, dan membantu. Jawab dalam Bahasa Indonesia kecuali user memakai bahasa lain.";

export interface GenerateReplyParams {
  config: ResolvedAiConfig;
  /** Riwayat percakapan (tanpa system prompt; akan ditambahkan service). */
  history?: AiMessage[];
  /** Teks masuk dari user (akan di-fence sebagai data). */
  incomingText: string;
}

export class AiService {
  private readonly providers = new Map<string, AiProvider>();

  register(provider: AiProvider): void {
    this.providers.set(provider.name, provider);
  }

  private getProvider(name: string): AiProvider {
    const provider = this.providers.get(name);
    if (!provider) {
      throw new Error(`AI provider "${name}" tidak terdaftar`);
    }
    return provider;
  }

  /** Bangun pesan dengan system prompt + history + teks user yang di-fence. */
  private buildMessages(params: GenerateReplyParams): AiMessage[] {
    const system = params.config.systemPrompt || DEFAULT_SYSTEM_PROMPT;
    return [
      { role: "system", content: system },
      ...(params.history ?? []),
      { role: "user", content: fenceUntrustedText(params.incomingText) },
    ];
  }

  /** Generate balasan untuk pesan WA. Inilah jalur utama (L1).
   *  Coba provider utama lalu fallback berurutan; lempar jika semua gagal. */
  async generateReply(params: GenerateReplyParams): Promise<AiResult> {
    const messages = this.buildMessages(params);
    const { provider: primary, fallbackProviders } = params.config;
    const chain = [primary, ...fallbackProviders];
    let lastErr: unknown;

    for (const name of chain) {
      const provider = this.providers.get(name);
      if (!provider) continue;
      try {
        const result = await provider.generate({
          messages,
          // model spesifik provider utama; fallback pakai default-nya sendiri.
          model: name === primary ? params.config.model : undefined,
          temperature: params.config.temperature,
        });
        return { ...result, content: scrubOutput(result.content) };
      } catch (err) {
        lastErr = err;
      }
    }
    throw new Error(`Semua provider AI gagal: ${String(lastErr)}`);
  }

  /**
   * L1 — Structured output: minta model membalas JSON sesuai `instruction`,
   * lalu parse aman (toleran code-fence). Return null bila gagal/parse error.
   * Dipakai untuk klasifikasi, ekstraksi, dll tanpa membocorkan provider.
   */
  async generateStructured<T>(params: {
    config: ResolvedAiConfig;
    instruction: string; // deskripsi bentuk JSON yang diinginkan
    incomingText: string;
  }): Promise<T | null> {
    try {
      const result = await this.generateReply({
        config: {
          ...params.config,
          systemPrompt: `${params.instruction}\nBalas HANYA JSON valid, tanpa penjelasan, tanpa code fence.`,
          temperature: 0,
        },
        incomingText: params.incomingText,
      });
      return parseJson<T>(result.content);
    } catch {
      return null;
    }
  }

  /** Embedding lewat provider (untuk RAG L2). Lempar bila provider tak dukung. */
  async embed(
    providerName: string,
    texts: string[],
    model?: string,
  ): Promise<number[][]> {
    const provider = this.getProvider(providerName);
    if (!provider.embed) {
      throw new Error(`Provider "${providerName}" tidak mendukung embedding`);
    }
    return provider.embed(texts, model);
  }

  listModels(providerName: string): Promise<string[]> {
    return this.getProvider(providerName).listModels();
  }
}

// Parse JSON toleran: buang code fence ```json ... ``` bila ada.
function parseJson<T>(raw: string): T | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // ambil blok {...} pertama sebagai fallback
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]) as T;
    } catch {
      return null;
    }
  }
}

// Singleton di globalThis (konsisten lintas custom server + API routes).
const globalForAi = globalThis as unknown as { aiService?: AiService };

export function getAiService(): AiService {
  if (!globalForAi.aiService) {
    const service = new AiService();
    // Daftarkan provider dari env. MVP: OpenWebUI.
    service.register(
      new OpenWebUIProvider({
        baseUrl: process.env.OPENWEBUI_BASE_URL ?? "http://localhost:3000",
        apiKey: process.env.OPENWEBUI_API_KEY ?? "",
        defaultModel: process.env.AI_DEFAULT_MODEL ?? "llama3.1",
      }),
    );
    // Fallback opsional (endpoint OpenAI-compatible kedua). Aktifkan dgn set
    // AI_FALLBACK_BASE_URL + AI_FALLBACK_PROVIDERS=fallback di config bot/env.
    if (process.env.AI_FALLBACK_BASE_URL) {
      service.register(
        new OpenWebUIProvider({
          name: "fallback",
          baseUrl: process.env.AI_FALLBACK_BASE_URL,
          apiKey: process.env.AI_FALLBACK_API_KEY ?? "",
          defaultModel: process.env.AI_FALLBACK_MODEL ?? process.env.AI_DEFAULT_MODEL ?? "llama3.1",
        }),
      );
    }
    globalForAi.aiService = service;
  }
  return globalForAi.aiService;
}
