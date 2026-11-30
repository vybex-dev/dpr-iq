/**
 * Central AI/provider configuration. Everything is overridable via env so a
 * model retirement or a quota change never needs a code edit.
 *
 *   GEMINI_MODEL          default: gemini-3.8-flash
 *   GROQ_MODEL            default: qwen/qwen3.8-27b (must be a Qwen model, as before)
 *   LLM_TIMEOUT_MS        per-request timeout, default 40000
 *   LLM_MAX_RETRIES       retries on 429/5xx/timeouts, default 2
 *   EXTRACT_MAX_WINDOWS   max LLM windows per extractor per document, default 6
 *   EXTRACT_WINDOW_CHARS  characters per LLM window, default 22000
 *   EXTRACT_CONCURRENCY   parallel LLM calls per extractor, default 3
 *   EXTRACT_BUDGET_MS     wall-clock budget for one document, default 50000
 */

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function geminiModel(): string {
  return process.env.GEMINI_MODEL || "gemini-3.8-flash";
}

export function geminiUrl(stream = false): string {
  const method = stream ? "streamGenerateContent" : "generateContent";
  return `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel()}:${method}`;
}

export function groqModel(): string {
  return process.env.GROQ_MODEL || "qwen/qwen3.8-27b";
}

export const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

export const llmTimeoutMs = () => intEnv("LLM_TIMEOUT_MS", 40_000);
export const llmMaxRetries = () => intEnv("LLM_MAX_RETRIES", 2);

export const extractMaxWindows = () => intEnv("EXTRACT_MAX_WINDOWS", 6);
export const extractWindowChars = () => intEnv("EXTRACT_WINDOW_CHARS", 22_000);
export const extractConcurrency = () => intEnv("EXTRACT_CONCURRENCY", 3);
export const extractBudgetMs = () => intEnv("EXTRACT_BUDGET_MS", 50_000);
