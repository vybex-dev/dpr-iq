import { generateStructuredJSON } from "@/lib/ai/llm";
import type { ExtractedDocumentData } from "@/lib/types";
import {
  runDeterministicIRCChecks,
  type DraftObservation,
} from "./ircRules";

const SYSTEM_PROMPT = `You are a Principal Highway Design Reviewer for NHAI auditing DPR documents against IRC codes (IRC:73-1980, IRC:38-1988, IRC:SP:84-2019, IRC:37-2018, IRC:5-2015).
Given extracted design parameters, structures, and summaries from project documents, identify technical/geometric/structural discrepancies, IRC non-compliances, or engineering risks.

Return strictly valid JSON:
{
  "observations": [
    {
      "severity": "critical" | "major" | "minor" | "advisory",
      "title": "concise finding title",
      "description": "detailed technical explanation citing exact values",
      "sourceDoc": "exact filename",
      "sourcePage": "Page X",
      "extractedValue": "value found in doc",
      "requiredValue": "IRC code requirement",
      "codeReference": "e.g. IRC:SP:84-2019 Sec 2.2",
      "suggestedAction": "concrete engineering action"
    }
  ]
}
Only report genuine issues backed by the provided data (max 6 observations).`;

export async function runTechnicalValidator(
  docs: ExtractedDocumentData[]
): Promise<DraftObservation[]> {
  const deterministic = runDeterministicIRCChecks(docs);

  const context = docs
    .map((d) => ({
      fileName: d.fileName,
      category: d.category,
      designParams: d.designParams.slice(0, 15),
      structures: d.structures.slice(0, 15),
      summary: d.summary,
    }))
    .slice(0, 8);

  if (context.length === 0) return deterministic;

  try {
    const { data } = await generateStructuredJSON<{
      observations?: Array<Omit<DraftObservation, "checkType">>;
    }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: JSON.stringify(context).slice(0, 22000),
    });

    const aiObs: DraftObservation[] = Array.isArray(data.observations)
      ? data.observations
          .filter((o) => o.title && o.description)
          .map((o) => ({
            ...o,
            checkType: "technical" as const,
            sourceDoc: o.sourceDoc || docs[0]?.fileName || "Project Documents",
          }))
      : [];

    return [...deterministic, ...aiObs];
  } catch {
    return deterministic;
  }
}
