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

  /** Generate balasan untuk pesan WA. Inilah jalur utama (L1). */
  async generateReply(params: GenerateReplyParams): Promise<AiResult> {
    const provider = this.getProvider(params.config.provider);
    const result = await provider.generate({
      messages: this.buildMessages(params),
      model: params.config.model,
      temperature: params.config.temperature,
    });
    return { ...result, content: scrubOutput(result.content) };
  }

  listModels(providerName: string): Promise<string[]> {
    return this.getProvider(providerName).listModels();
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
    globalForAi.aiService = service;
  }
  return globalForAi.aiService;
}
