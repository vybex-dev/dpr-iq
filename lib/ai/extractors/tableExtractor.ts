import { generateStructuredJSON, type LLMProvider } from "@/lib/ai/llm";
import type { ExtractedTable } from "@/lib/types";

export interface InputChunk {
  pageNumber: number;
  text: string;
  chunkIndex: number;
}

export function batchChunksByCharLimit(
  chunks: InputChunk[],
  maxChars = 22000
): InputChunk[][] {
  if (chunks.length === 0) return [];
  const batches: InputChunk[][] = [];
  let current: InputChunk[] = [];
  let currentChars = 0;

  for (const chunk of chunks) {
    const chunkLen = chunk.text.length + 32;
    if (current.length > 0 && currentChars + chunkLen > maxChars) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(chunk);
    currentChars += chunkLen;
  }

  if (current.length > 0) batches.push(current);
  return batches;
}

export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let nextIndex = 0;

  async function runNext(): Promise<void> {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      try {
        const value = await worker(items[idx], idx);
        results[idx] = { status: "fulfilled", value };
      } catch (reason) {
        results[idx] = { status: "rejected", reason };
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    () => runNext()
  );
  await Promise.all(workers);
  return results;
}

const SYSTEM_PROMPT = `You are a civil engineering & NHAI DPR document parser.
Extract any tabular data (schedules, chainage tables, structure inventories, geometric design tables, BOQ tables) from the provided pages.
Return strictly valid JSON matching:
{
  "tables": [
    {
      "title": "string (optional table title or heading)",
      "pageNumber": number,
      "headers": ["col1", "col2"],
      "rows": [["val1", "val2"]]
    }
  ]
}
Keep rows concise (max 15 rows per table, max 8 tables per batch). If no clear tables exist, return {"tables": []}.`;

export async function extractTables(
  chunks: InputChunk[],
  fileName: string
): Promise<{ tables: ExtractedTable[]; provider: LLMProvider }> {
  const batches = batchChunksByCharLimit(chunks, 24000);
  if (batches.length === 0) {
    throw new Error(`No text chunks available for table extraction (${fileName})`);
  }

  const settled = await runWithConcurrency(batches, 3, async (batch) => {
    const sampleText = batch
      .map((c) => `[Page ${c.pageNumber}]\n${c.text}`)
      .join("\n\n---\n\n")
      .slice(0, 24500);

    return generateStructuredJSON<{ tables?: ExtractedTable[] }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: `Document: ${fileName}\n\n${sampleText}`,
    });
  });

  const tables: ExtractedTable[] = [];
  const seen = new Set<string>();
  const errors: string[] = [];
  let provider: LLMProvider = "groq";
  let successes = 0;

  for (const res of settled) {
    if (res.status === "rejected") {
      errors.push(res.reason instanceof Error ? res.reason.message : String(res.reason));
      continue;
    }
    successes++;
    if (res.value.provider === "gemini") provider = "gemini";
    const batchTables = Array.isArray(res.value.data.tables)
      ? res.value.data.tables.filter(
          (t) =>
            Array.isArray(t.headers) &&
            t.headers.length > 0 &&
            Array.isArray(t.rows)
        )
      : [];

    for (const t of batchTables) {
      const key = `${t.pageNumber}::${(t.title ?? "").trim()}::${t.headers.join("|")}`;
      if (!seen.has(key)) {
        seen.add(key);
        tables.push(t);
      }
    }
  }

  if (successes === 0) {
    throw new Error(
      `Table extraction failed for ${fileName}: ${errors[0] || "All batches failed"}`
    );
  }

  return { tables, provider };
}
