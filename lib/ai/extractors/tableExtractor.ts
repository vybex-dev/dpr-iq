import { generateStructuredJSON, type LLMProvider } from "@/lib/ai/llm";
import { numbersIn, hasNumberToken } from "@/lib/ai/grounding";
import type { ExtractedTable } from "@/lib/types";
import { type InputChunk } from "./chunking";
import { pageMap, planExtraction, runPlanned, windowText, type ExtractionPlan } from "./windowing";

export { batchChunksByCharLimit, runWithConcurrency, type InputChunk } from "./chunking";

const SYSTEM_PROMPT = `You are a civil engineering & NHAI DPR document parser.
Extract any tabular data (schedules, chainage tables, structure inventories, geometric design tables, BOQ tables) from the provided pages.
Copy cell values exactly as printed; never compute or invent values.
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
  fileName: string,
  plan: ExtractionPlan = planExtraction(chunks)
): Promise<{ tables: ExtractedTable[]; provider: LLMProvider }> {
  if (plan.batches.length === 0) {
    throw new Error(`No text chunks available for table extraction (${fileName})`);
  }

  const { results, errors } = await runPlanned(plan, "Tables", (batch) =>
    generateStructuredJSON<{ tables?: ExtractedTable[] }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: `Document: ${fileName}\n\n${windowText(batch, 24500)}`,
    }).then((r) => ({ r, batch }))
  );

  const tables: ExtractedTable[] = [];
  const seen = new Set<string>();
  let provider: LLMProvider = "groq";
  let dropped = 0;

  for (const { value } of results) {
    const { r, batch } = value;
    if (r.provider === "gemini") provider = "gemini";
    const pages = pageMap(batch);
    const batchTables = Array.isArray(r.data.tables)
      ? r.data.tables.filter(
          (t) => Array.isArray(t.headers) && t.headers.length > 0 && Array.isArray(t.rows)
        )
      : [];

    for (const t of batchTables) {
      // Every number in the table must exist on the cited page (or the window as a whole).
      const nums = numbersIn(t.rows.flat().join(" "));
      const pageText = pages.get(t.pageNumber) ?? [...pages.values()].join("\n");
      const bad = nums.filter((n) => !hasNumberToken(pageText, n)).length;
      if (nums.length > 0 && bad / nums.length > 0.2) {
        dropped++;
        continue;
      }
      const key = `${t.pageNumber}::${(t.title ?? "").trim()}::${t.headers.join("|")}`;
      if (!seen.has(key)) {
        seen.add(key);
        tables.push(t);
      }
    }
  }
  if (dropped > 0) plan.warnings.push(`Tables: ${dropped} table(s) dropped because their numbers were not found in the source pages.`);

  if (results.length === 0) {
    throw new Error(`Table extraction failed for ${fileName}: ${errors[0] || "No windows analysed"}`);
  }

  return { tables, provider };
}
