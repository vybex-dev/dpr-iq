import { generateStructuredJSON } from "@/lib/ai/llm";
import { groundObservations } from "@/lib/ai/grounding";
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
Only report genuine issues backed by the provided data (max 6 observations). Quote extractedValue exactly as it appears in the data; never invent numbers, files or pages. If nothing is wrong, return {"observations": []}.`;

const CONTEXT_CHAR_BUDGET = 22000;

/** LLM judgement may raise concerns but never a "critical" – only deterministic rules do. */
function capLlmSeverity(sev: DraftObservation["severity"]): DraftObservation["severity"] {
  return sev === "critical" ? "major" : sev;
}

export async function runTechnicalValidator(
  docs: ExtractedDocumentData[]
): Promise<DraftObservation[]> {
  const deterministic = runDeterministicIRCChecks(docs);

  // Build the context document by document so it is never cut mid-JSON.
  const context: Array<Record<string, unknown>> = [];
  let used = 0;
  for (const d of docs.slice(0, 8)) {
    const entry = {
      fileName: d.fileName,
      category: d.category,
      designParams: d.designParams.slice(0, 15),
      structures: d.structures.slice(0, 15),
      summary: d.summary,
    };
    const len = JSON.stringify(entry).length;
    if (used + len > CONTEXT_CHAR_BUDGET && context.length > 0) break;
    context.push(entry);
    used += len;
  }

  if (context.length === 0) return deterministic;
  const contextText = JSON.stringify(context);

  try {
    const { data } = await generateStructuredJSON<{
      observations?: Array<Omit<DraftObservation, "checkType">>;
    }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: contextText,
    });

    const known = new Set(docs.map((d) => d.fileName));
    const candidates: DraftObservation[] = Array.isArray(data.observations)
      ? data.observations
          .filter((o) => o.title && o.description && known.has(o.sourceDoc))
          .map((o) => ({
            ...o,
            severity: capLlmSeverity(o.severity),
            checkType: "technical" as const,
            evidenceKind: "source" as const,
            origin: "llm" as const,
          }))
      : [];

    // Numbers the model quotes as "extracted" must exist in what it was shown.
    const { kept } = groundObservations(candidates, contextText, {
      requireExtracted: true,
      checkRequired: false,
    });

    return [...deterministic, ...kept];
  } catch {
    return deterministic;
  }
}
