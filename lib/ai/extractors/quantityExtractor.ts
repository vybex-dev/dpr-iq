import { generateStructuredJSON, type LLMProvider } from "@/lib/ai/llm";
import { allNumbersGrounded, locatePage } from "@/lib/ai/grounding";
import type { ExtractedQuantity } from "@/lib/types";
import { type InputChunk } from "./chunking";
import { pageMap, planExtraction, runPlanned, windowText, type ExtractionPlan } from "./windowing";

const SYSTEM_PROMPT = `You are a highway quantity surveyor reviewing an NHAI DPR, BOQ, or Cost Estimate.
Extract key BOQ line items, quantities, units, rates, and cost/amount figures (in INR / Lakhs / Crores).
Copy numbers exactly as printed. Never compute a missing amount or rate; leave the field empty instead.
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
  fileName: string,
  plan: ExtractionPlan = planExtraction(chunks)
): Promise<{ quantities: ExtractedQuantity[]; provider: LLMProvider }> {
  if (plan.batches.length === 0) {
    throw new Error(`No text chunks available for quantity extraction (${fileName})`);
  }

  const { results, errors } = await runPlanned(plan, "Quantities", (batch) =>
    generateStructuredJSON<{ quantities?: ExtractedQuantity[] }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: `Document: ${fileName}\n\n${windowText(batch, 22500)}`,
    }).then((r) => ({ r, batch }))
  );

  const quantities: ExtractedQuantity[] = [];
  const seen = new Set<string>();
  let provider: LLMProvider = "groq";
  let dropped = 0;

  for (const { value } of results) {
    const { r, batch } = value;
    if (r.provider === "gemini") provider = "gemini";
    const pages = pageMap(batch);
    const items = Array.isArray(r.data.quantities) ? r.data.quantities.filter((q) => q.description) : [];

    for (const q of items) {
      const claim = [q.quantity, q.rate, q.amount].filter(Boolean).join(" ");
      let page = q.pageNumber;
      if (claim) {
        const found = locatePage(pages, q.pageNumber, (t) => allNumbersGrounded(claim, t));
        if (found === null) {
          dropped++;
          continue;
        }
        page = found;
      }
      const item = { ...q, pageNumber: page };
      const key = `${item.itemCode ?? ""}-${item.description}-${item.pageNumber}`;
      if (!seen.has(key)) {
        seen.add(key);
        quantities.push(item);
      }
    }
  }
  if (dropped > 0) plan.warnings.push(`Quantities: ${dropped} line item(s) dropped because their figures were not found in the source pages.`);

  if (results.length === 0) {
    throw new Error(`Quantity extraction failed for ${fileName}: ${errors[0] || "No windows analysed"}`);
  }

  return { quantities, provider };
}
