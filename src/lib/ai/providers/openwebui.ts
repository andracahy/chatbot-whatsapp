import type {
  AiGenerateParams,
  AiProvider,
  AiResult,
} from "@/lib/ai/types";

// Provider OpenWebUI — OpenAI-compatible.
//   chat: POST {baseUrl}/api/chat/completions  (Authorization: Bearer sk-...)
//   list: GET  {baseUrl}/api/models
// Ref: https://docs.openwebui.com/reference/api-endpoints/

export interface OpenWebUIConfig {
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  name?: string; // nama registry (default "openwebui"); beda untuk endpoint fallback
}

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{ message?: { content?: string } }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

interface ModelsResponse {
  data?: Array<{ id?: string }>;
}

export class OpenWebUIProvider implements AiProvider {
  readonly name: string;
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly defaultModel: string;

  constructor(config: OpenWebUIConfig) {
    this.name = config.name ?? "openwebui";
    // Buang trailing slash supaya path join konsisten.
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.apiKey = config.apiKey;
    this.defaultModel = config.defaultModel;
  }

  private headers(): Record<string, string> {
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.apiKey}`,
    };
  }

  async generate(params: AiGenerateParams): Promise<AiResult> {
    const model = params.model || this.defaultModel;
    const res = await fetch(`${this.baseUrl}/api/chat/completions`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        model,
        messages: params.messages,
        temperature: params.temperature,
        max_tokens: params.maxTokens,
        stream: false,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(
        `OpenWebUI generate gagal (${res.status}): ${body.slice(0, 300)}`,
      );
    }

    const data = (await res.json()) as ChatCompletionResponse;
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error("OpenWebUI mengembalikan respons kosong");
    }

    return {
      content,
      model: data.model || model,
      usage: data.usage && {
        promptTokens: data.usage.prompt_tokens,
        completionTokens: data.usage.completion_tokens,
        totalTokens: data.usage.total_tokens,
      },
    };
  }

  // Embedding via endpoint OpenAI-compatible: POST {baseUrl}/api/embeddings.
  async embed(texts: string[], model?: string): Promise<number[][]> {
    const res = await fetch(`${this.baseUrl}/api/embeddings`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        model: model || process.env.AI_EMBED_MODEL || this.defaultModel,
        input: texts,
      }),
    });
    if (!res.ok) {
      throw new Error(`OpenWebUI embed gagal (${res.status})`);
    }
    const data = (await res.json()) as {
      data?: Array<{ embedding?: number[] }>;
    };
    return (data.data ?? []).map((d) => d.embedding ?? []);
  }

  async listModels(): Promise<string[]> {
    const res = await fetch(`${this.baseUrl}/api/models`, {
      headers: this.headers(),
    });
    if (!res.ok) {
      throw new Error(`OpenWebUI listModels gagal (${res.status})`);
    }
    const data = (await res.json()) as ModelsResponse;
    return (data.data ?? [])
      .map((m) => m.id)
      .filter((id): id is string => Boolean(id));
  }
}
