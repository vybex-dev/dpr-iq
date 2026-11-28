import { generateGeminiJSON } from "./gemini";
import { generateGroqJSON } from "./groq";

export type LLMProvider = "gemini" | "groq" | "heuristic";

export async function generateStructuredJSON<T>(options: {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
}): Promise<{ data: T; provider: "gemini" | "groq" }> {
  // Try Gemini 2.0 Flash first
  if (process.env.GEMINI_API_KEY) {
    try {
      const data = await generateGeminiJSON<T>({
        systemPrompt: options.systemPrompt,
        userPrompt: options.userPrompt,
        temperature: options.temperature ?? 0.1,
      });
      return { data, provider: "gemini" };
    } catch (geminiErr) {
      console.warn(
        "Gemini failed, falling back to Groq:",
        geminiErr instanceof Error ? geminiErr.message : geminiErr
      );
    }
  }

  // Fallback to Groq llama-3.3-70b
  if (process.env.GROQ_API_KEY) {
    const data = await generateGroqJSON<T>({
      systemPrompt: options.systemPrompt,
      userPrompt: options.userPrompt,
      temperature: options.temperature ?? 0.1,
    });
    return { data, provider: "groq" };
  }

  throw new Error("No AI provider available (GEMINI_API_KEY / GROQ_API_KEY)");
}
