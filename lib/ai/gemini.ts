import { geminiModel, geminiUrl, llmMaxRetries, llmTimeoutMs } from "./config";
import { fetchWithRetry, parseJsonLoose } from "./json";

export const DEFAULT_GEMINI_MODEL = "gemini-2.0-flash";
/** Kept for existing imports; prefer geminiModel() from ./config. */
export const GEMINI_MODEL = geminiModel();

export interface GeminiJSONOptions {
  systemPrompt?: string;
  userPrompt: string;
  temperature?: number;
  maxOutputTokens?: number;
}

export async function generateGeminiJSON<T = unknown>(
  options: GeminiJSONOptions,
): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const body: Record<string, unknown> = {
    contents: [{ role: "user", parts: [{ text: options.userPrompt }] }],
    generationConfig: {
      temperature: options.temperature ?? 0.1,
      maxOutputTokens: options.maxOutputTokens ?? 8192,
      responseMimeType: "application/json",
    },
  };

  if (options.systemPrompt) {
    body.systemInstruction = { parts: [{ text: options.systemPrompt }] };
  }

  // The key travels in a header, never in the URL (URLs end up in logs).
  const res = await fetchWithRetry(
    geminiUrl(false),
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
    },
    { timeoutMs: llmTimeoutMs(), retries: llmMaxRetries() },
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      finishReason?: string;
    }>;
  };

  const rawText = json.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("");
  if (!rawText) {
    throw new Error("Gemini returned an empty response");
  }

  return parseJsonLoose<T>(rawText);
}
