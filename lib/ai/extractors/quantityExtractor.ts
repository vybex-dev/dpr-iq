import { generateStructuredJSON, type LLMProvider } from "@/lib/ai/llm";
import type { ExtractedQuantity } from "@/lib/types";
import type { InputChunk } from "./tableExtractor";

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
Return up to 25 most significant items. If no quantities or cost figures are present, return {"quantities": []}.`;

export async function extractQuantities(
  chunks: InputChunk[],
  fileName: string
): Promise<{ quantities: ExtractedQuantity[]; provider: LLMProvider }> {
  const sampleText = chunks
    .slice(0, 12)
    .map((c) => `[Page ${c.pageNumber}]\n${c.text}`)
    .join("\n\n---\n\n")
    .slice(0, 22000);

  try {
    const { data, provider } = await generateStructuredJSON<{
      quantities?: ExtractedQuantity[];
    }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: `Document: ${fileName}\n\n${sampleText}`,
    });

    const quantities = Array.isArray(data.quantities)
      ? data.quantities.filter((q) => q.description)
      : [];

    return { quantities, provider };
  } catch {
    return { quantities: [], provider: "heuristic" };
  }
}
