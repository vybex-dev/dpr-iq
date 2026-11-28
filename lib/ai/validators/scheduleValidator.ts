import { generateStructuredJSON } from "@/lib/ai/llm";
import type { ExtractedDocumentData } from "@/lib/types";
import type { DraftObservation } from "./ircRules";

const SYSTEM_PROMPT = `You are an NHAI Contract & Technical Schedule Auditor.
Cross-validate Schedule A (Site/ROW/Existing Structures), Schedule B (Scope of Work), Schedule C (Project Facilities), Schedule D (Specifications & Standards), BOQ, and the Main DPR Report.
Look for mismatches in:
- Total project length or start/end chainages across documents
- Number or chainage of Major Bridges, Minor Bridges, Culverts, ROBs, VUPs between Schedule A, Schedule B, and DPR
- Conflicting carriageway widths, ROW widths, or service road lengths
- Facilities in Schedule C missing from BOQ/Schedule B

Return strictly valid JSON:
{
  "observations": [
    {
      "severity": "critical" | "major" | "minor" | "advisory",
      "title": "concise mismatch title",
      "description": "explain the exact discrepancy between the two documents",
      "sourceDoc": "primary filename vs compared filename",
      "sourcePage": "Page X",
      "extractedValue": "value in Doc 1",
      "requiredValue": "value in Doc 2",
      "codeReference": "EPC / NHAI Schedule Consistency",
      "suggestedAction": "how to reconcile the schedules"
    }
  ]
}
Report only genuine cross-document discrepancies (max 6).`;

export async function runScheduleValidator(
  docs: ExtractedDocumentData[]
): Promise<DraftObservation[]> {
  if (docs.length < 2) {
    return [
      {
        checkType: "schedule",
        severity: "advisory",
        title: "Cross-document schedule comparison limited",
        description: `Only ${docs.length} extracted document available. Upload at least two documents (e.g., Schedule A, Schedule B, DPR Report) to run full cross-schedule reconciliation.`,
        sourceDoc: docs[0]?.fileName ?? "Project Workspace",
        suggestedAction:
          "Upload Schedule A, B, C, D and the Main DPR Report and run AI Extraction.",
      },
    ];
  }

  const deterministic: DraftObservation[] = [];

  // Deterministic structure-count mismatch check between Schedule A/B/DPR
  const withStructures = docs.filter((d) => d.structures.length > 0);
  if (withStructures.length >= 2) {
    const counts = withStructures.map((d) => ({
      name: d.fileName,
      category: d.category,
      count: d.structures.length,
    }));
    const min = Math.min(...counts.map((c) => c.count));
    const max = Math.max(...counts.map((c) => c.count));
    if (max - min >= 3) {
      const lowDoc = counts.find((c) => c.count === min)!;
      const highDoc = counts.find((c) => c.count === max)!;
      deterministic.push({
        checkType: "schedule",
        severity: "major",
        title: "Structure inventory count variance across documents",
        description: `${highDoc.name} lists ${highDoc.count} structures whereas ${lowDoc.name} lists ${lowDoc.count} structures. Ensure all bridges, culverts, and grade separators are reconciled across schedules.`,
        sourceDoc: `${highDoc.name} vs ${lowDoc.name}`,
        extractedValue: `${lowDoc.count} structures in ${lowDoc.name}`,
        requiredValue: `${highDoc.count} structures in ${highDoc.name}`,
        codeReference: "NHAI EPC Schedule A ↔ Schedule B",
        suggestedAction:
          "Reconcile structure inventory tables between Schedule A, Schedule B, and the DPR structures chapter.",
      });
    }
  }

  const compactContext = docs
    .map((d) => ({
      fileName: d.fileName,
      category: d.category,
      summary: d.summary,
      chainages: d.chainages.slice(0, 10),
      structures: d.structures.slice(0, 12),
      designParams: d.designParams.slice(0, 10),
    }))
    .slice(0, 8);

  try {
    const { data } = await generateStructuredJSON<{
      observations?: Array<Omit<DraftObservation, "checkType">>;
    }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: JSON.stringify(compactContext).slice(0, 24000),
    });

    const aiObs: DraftObservation[] = Array.isArray(data.observations)
      ? data.observations
          .filter((o) => o.title && o.description)
          .map((o) => ({
            ...o,
            checkType: "schedule" as const,
            sourceDoc: o.sourceDoc || "Schedule Cross-Check",
          }))
      : [];

    return [...deterministic, ...aiObs];
  } catch {
    return deterministic;
  }
}
