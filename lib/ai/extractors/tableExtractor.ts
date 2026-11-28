import { generateStructuredJSON, type LLMProvider } from "@/lib/ai/llm";
import type { ExtractedTable } from "@/lib/types";

export interface InputChunk {
  pageNumber: number;
  text: string;
  chunkIndex: number;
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
Keep rows concise (max 15 rows per table, max 8 tables total). If no clear tables exist, return {"tables": []}.`;

export async function extractTables(
  chunks: InputChunk[],
  fileName: string
): Promise<{ tables: ExtractedTable[]; provider: LLMProvider }> {
  const sampleText = chunks
    .slice(0, 12)
    .map((c) => `[Page ${c.pageNumber}]\n${c.text}`)
    .join("\n\n---\n\n")
    .slice(0, 24000);

  try {
    const { data, provider } = await generateStructuredJSON<{
      tables?: ExtractedTable[];
    }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: `Document: ${fileName}\n\n${sampleText}`,
    });

    const tables = Array.isArray(data.tables)
      ? data.tables.filter(
          (t) =>
            Array.isArray(t.headers) &&
            t.headers.length > 0 &&
            Array.isArray(t.rows)
        )
      : [];

    return { tables, provider };
  } catch {
    return { tables: [], provider: "heuristic" };
  }
}
