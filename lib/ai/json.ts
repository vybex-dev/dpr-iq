/**
 * Tolerant JSON parser for LLM output. Handles the things real models do even
 * when asked for "strictly valid JSON": markdown fences, <think>…</think>
 * reasoning blocks (Qwen), and prose before/after the object.
 */
export function parseJsonLoose<T = unknown>(raw: string): T {
  let s = raw.trim();
  s = s.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();

  try {
    return JSON.parse(s) as T;
  } catch {
    // fall through to brace extraction
  }

  const start = s.search(/[{[]/);
  if (start >= 0) {
    const open = s[start];
    const close = open === "{" ? "}" : "]";
    const end = s.lastIndexOf(close);
    if (end > start) {
      return JSON.parse(s.slice(start, end + 1)) as T;
    }
  }
  throw new Error("Model response was not valid JSON (possibly truncated)");
}

/** fetch with timeout + bounded retries on 429 / 5xx / network errors. */
export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  opts: { timeoutMs: number; retries: number }
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= opts.retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(opts.timeoutMs),
      });
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(`HTTP ${res.status}`);
        if (attempt < opts.retries) {
          const retryAfter = Number(res.headers.get("retry-after"));
          const wait =
            Number.isFinite(retryAfter) && retryAfter > 0
              ? Math.min(retryAfter * 1000, 8000)
              : 800 * 2 ** attempt;
          await new Promise((r) => setTimeout(r, wait));
          continue;
        }
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < opts.retries) {
        await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
        continue;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Request failed");
}
