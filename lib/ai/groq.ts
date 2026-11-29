const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
export const DEFAULT_GROQ_MODEL = "qwen/qwen3.8-27b";

export function resolveGroqModel(): string {
  const configured = process.env.GROQ_MODEL?.trim();
  if (!configured) return DEFAULT_GROQ_MODEL;
  if (!configured.toLowerCase().includes("qwen")) {
    console.warn(
      `[groq] Non-Qwen GROQ_MODEL "${configured}" is disallowed; using ${DEFAULT_GROQ_MODEL}`
    );
    return DEFAULT_GROQ_MODEL;
  }
  return configured;
}

export const GROQ_MODEL = resolveGroqModel();

export interface GroqJSONOptions {
  systemPrompt?: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
}

export async function generateGroqJSON<T = unknown>(
  options: GroqJSONOptions
): Promise<T> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error("GROQ_API_KEY is not configured");
  }

  const messages: Array<{ role: "system" | "user"; content: string }> = [];
  if (options.systemPrompt) {
    messages.push({ role: "system", content: options.systemPrompt });
  }
  messages.push({ role: "user", content: options.userPrompt });

  const res = await fetch(GROQ_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages,
      temperature: options.temperature ?? 0.1,
      max_tokens: options.maxTokens ?? 4096,
      response_format: { type: "json_object" },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Groq API error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  const rawText = json.choices?.[0]?.message?.content;
  if (!rawText) {
    throw new Error("Groq returned an empty response");
  }

  return JSON.parse(rawText) as T;
}
