import { generateStructuredJSON, type LLMProvider } from "@/lib/ai/llm";
import type { ExtractedQuantity } from "@/lib/types";
import {
  batchChunksByCharLimit,
  runWithConcurrency,
  type InputChunk,
} from "./tableExtractor";

const SYSTEM_PROMPT = `You are a highway quantity surveyor reviewing an NHAI DPR, BOQ, or Cost Estimate.
Extract key BOQ line items, quantities, units, rates, and cost/amount figures (in INR / Lakhs / Crores).
Return strictly valid JSON:
{
  "quantities": [
    {
      "itemCode": "string (optional)",
      "description": "string",
      "unit": "string (e.g., cum, sqm, km, MT, Nos, Cr)",
      "quantity": "string",
      "rate": "string",
      "amount": "string",
      "pageNumber": number
    }
  ]
}
Return up to 25 most significant items per batch. If no quantities or cost figures are present, return {"quantities": []}.`;

export async function extractQuantities(
  chunks: InputChunk[],
  fileName: string
): Promise<{ quantities: ExtractedQuantity[]; provider: LLMProvider }> {
  const batches = batchChunksByCharLimit(chunks, 22000);
  if (batches.length === 0) {
    throw new Error(
      `No text chunks available for quantity extraction (${fileName})`
    );
  }

  const settled = await runWithConcurrency(batches, 3, async (batch) => {
    const sampleText = batch
      .map((c) => `[Page ${c.pageNumber}]\n${c.text}`)
      .join("\n\n---\n\n")
      .slice(0, 22500);

    return generateStructuredJSON<{ quantities?: ExtractedQuantity[] }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: `Document: ${fileName}\n\n${sampleText}`,
    });
  });

  const quantities: ExtractedQuantity[] = [];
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
    const batchItems = Array.isArray(res.value.data.quantities)
      ? res.value.data.quantities.filter((q) => q.description)
      : [];

    for (const q of batchItems) {
      const key = `${q.itemCode ?? ""}-${q.description}-${q.pageNumber}`;
      if (!seen.has(key)) {
        seen.add(key);
        quantities.push(q);
      }
    }
  }

  if (successes === 0) {
    throw new Error(
      `Quantity extraction failed for ${fileName}: ${errors[0] || "All batches failed"}`
    );
  }

  return { quantities, provider };
}
