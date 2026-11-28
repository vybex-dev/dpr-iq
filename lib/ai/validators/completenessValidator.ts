import type { DocumentCategory, ExtractedDocumentData } from "@/lib/types";
import type { DraftObservation } from "./ircRules";

const REQUIRED_CATEGORIES: Array<{
  category: DocumentCategory;
  label: string;
  severity: DraftObservation["severity"];
}> = [
  { category: "dpr", label: "Main DPR Report", severity: "major" },
  { category: "schedule_a", label: "Schedule A (Site of the Project)", severity: "critical" },
  { category: "schedule_b", label: "Schedule B (Development of Project)", severity: "critical" },
  { category: "schedule_c", label: "Schedule C (Project Facilities)", severity: "major" },
  { category: "schedule_d", label: "Schedule D (Specifications & Standards)", severity: "major" },
  { category: "boq", label: "Bill of Quantities (BOQ)", severity: "major" },
  { category: "drawing", label: "Plan & Profile / TCS Drawings", severity: "minor" },
];

export async function runCompletenessValidator(
  docs: ExtractedDocumentData[]
): Promise<DraftObservation[]> {
  const findings: DraftObservation[] = [];
  const presentCategories = new Set(docs.map((d) => d.category));

  // 1. Check required NHAI document matrix
  for (const req of REQUIRED_CATEGORIES) {
    if (!presentCategories.has(req.category)) {
      findings.push({
        checkType: "completeness",
        severity: req.severity,
        title: `Missing required DPR package: ${req.label}`,
        description: `No document categorized as "${req.label}" was found in the extracted project workspace. Complete NHAI DPR submissions require all core schedules and reports for end-to-end validation.`,
        sourceDoc: "Project Completeness Matrix",
        requiredValue: `${req.label} uploaded & parsed`,
        extractedValue: "Missing",
        codeReference: "NHAI DPR Submission Checklist",
        suggestedAction: `Upload the ${req.label} PDF and run AI Extraction to include it in cross-validation.`,
      });
    }
  }

  // 2. Surface missing/TBD sections flagged during Phase 3 extraction
  for (const doc of docs) {
    for (const missing of doc.missingSections.slice(0, 4)) {
      findings.push({
        checkType: "completeness",
        severity: "minor",
        title: `Incomplete or TBD section in ${doc.fileName}`,
        description: `AI extraction identified an incomplete, blank, or placeholder ("TBD") section: "${missing}".`,
        sourceDoc: doc.fileName,
        extractedValue: "Blank / TBD",
        requiredValue: "Completed technical/contractual data",
        suggestedAction: `Populate "${missing}" in ${doc.fileName} prior to final DPR approval.`,
      });
    }
  }

  return findings;
}
