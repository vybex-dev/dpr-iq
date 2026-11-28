import { generateStructuredJSON } from "@/lib/ai/llm";
import type { ExtractedDocumentData } from "@/lib/types";
import type { DraftObservation } from "./ircRules";

const SYSTEM_PROMPT = `You are an NHAI Quantity Surveyor & Cost Auditor.
Review the extracted BOQ items, quantities, rates, amounts, and project summaries.
Flag any:
- Arithmetic discrepancies (quantity × rate ≠ amount, or subtotals not matching total)
- Missing units, rates, or abnormally high/low unit rates for highway works
- Quantities inconsistent with project length or structure counts

Return strictly valid JSON:
{
  "observations": [
    {
      "severity": "critical" | "major" | "minor" | "advisory",
      "title": "concise quantity/cost finding",
      "description": "detailed explanation with figures",
      "sourceDoc": "exact filename",
      "sourcePage": "Page X",
      "extractedValue": "extracted quantity/cost",
      "requiredValue": "expected/verified value",
      "codeReference": "MoRTH / NHAI BOQ Standards",
      "suggestedAction": "recommended verification step"
    }
  ]
}
Only report genuine issues backed by the provided data (max 5). If no quantity data is available, return {"observations": []}.`;

export async function runQuantityValidator(
  docs: ExtractedDocumentData[]
): Promise<DraftObservation[]> {
  const docsWithQty = docs.filter((d) => d.quantities.length > 0);
  if (docsWithQty.length === 0) return [];

  const context = docsWithQty.map((d) => ({
    fileName: d.fileName,
    category: d.category,
    quantities: d.quantities.slice(0, 20),
    structuresCount: d.structures.length,
    chainages: d.chainages.slice(0, 5),
  }));

  try {
    const { data } = await generateStructuredJSON<{
      observations?: Array<Omit<DraftObservation, "checkType">>;
    }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: JSON.stringify(context).slice(0, 20000),
    });

    return Array.isArray(data.observations)
      ? data.observations
          .filter((o) => o.title && o.description)
          .map((o) => ({
            ...o,
            checkType: "quantity" as const,
            sourceDoc: o.sourceDoc || docsWithQty[0].fileName,
          }))
      : [];
  } catch {
    return [];
  }
}
