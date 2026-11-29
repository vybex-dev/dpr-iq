import type { ExtractedDocumentData, Severity } from "@/lib/types";
import type { DraftObservation } from "./ircRules";
import { runTechnicalValidator } from "./technicalValidator";
import { runScheduleValidator } from "./scheduleValidator";
import { runCompletenessValidator } from "./completenessValidator";
import { runQuantityValidator } from "./quantityValidator";

export type ValidationEvent =
  | { type: "status"; stage: string; message: string; progress: number }
  | { type: "observation"; observation: DraftObservation }
  | {
      type: "complete";
      observations: DraftObservation[];
      consistencyScore: number;
      severityCounts: Record<Severity, number>;
    };

const VALID_SEVERITIES = new Set<Severity>([
  "critical",
  "major",
  "minor",
  "advisory",
]);

export function classifySeverity(obs: DraftObservation): Severity {
  if (VALID_SEVERITIES.has(obs.severity)) return obs.severity;
  const text = `${obs.title} ${obs.description}`.toLowerCase();
  if (text.includes("safety") || text.includes("irc") || text.includes("missing required"))
    return "critical";
  if (text.includes("mismatch") || text.includes("discrepancy") || text.includes("variance"))
    return "major";
  if (text.includes("incomplete") || text.includes("tbd")) return "minor";
  return "advisory";
}

function extractChainageKey(obs: DraftObservation): string {
  const text = `${obs.title} ${obs.description} ${obs.suggestedAction}`;
  const match = text.match(
    /(?:(?:km|ch\.?)\s*)?\d+\s*\+\s*\d{3}(?:\s*(?:to|-|–)\s*(?:(?:km|ch\.?)\s*)?\d+\s*\+\s*\d{3})?/i
  );
  return match ? match[0].toLowerCase().replace(/\s+/g, "") : "";
}

export function deduplicateObservations(
  items: DraftObservation[]
): DraftObservation[] {
  const seen = new Set<string>();
  const unique: DraftObservation[] = [];

  for (const item of items) {
    const normalized: DraftObservation = {
      ...item,
      severity: classifySeverity(item),
    };
    const key = [
      normalized.checkType,
      normalized.title.toLowerCase().trim(),
      normalized.sourceDoc.toLowerCase().trim(),
      (normalized.sourcePage ?? "").toLowerCase().trim(),
      extractChainageKey(normalized),
      (normalized.extractedValue ?? "").toLowerCase().trim(),
    ].join("::");
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(normalized);
    }
  }

  const order: Record<Severity, number> = {
    critical: 0,
    major: 1,
    minor: 2,
    advisory: 3,
  };
  return unique.sort((a, b) => order[a.severity] - order[b.severity]);
}

export function computeSeverityCounts(
  items: DraftObservation[]
): Record<Severity, number> {
  const counts: Record<Severity, number> = {
    critical: 0,
    major: 0,
    minor: 0,
    advisory: 0,
  };
  for (const item of items) {
    counts[item.severity] = (counts[item.severity] ?? 0) + 1;
  }
  return counts;
}

export function computeConsistencyScore(
  items: DraftObservation[],
  extractedDocs?: ExtractedDocumentData[]
): number {
  if (extractedDocs && extractedDocs.length === 0) return 0;

  const counts = computeSeverityCounts(items);
  const penalty =
    counts.critical * 12 +
    counts.major * 6 +
    counts.minor * 2 +
    counts.advisory * 0.5;
  const rawScore = Math.max(15, Math.min(100, 100 - penalty));

  if (!extractedDocs) {
    return Math.round(rawScore);
  }

  // Coverage scoring: weight by document category coverage, extracted signals, and non-heuristic ratio
  const presentCategories = new Set(extractedDocs.map((d) => d.category));
  const expectedCategories = ["dpr", "schedule_a", "schedule_b", "schedule_c", "schedule_d"];
  const categoryCoverage =
    expectedCategories.filter((c) => presentCategories.has(c as ExtractedDocumentData["category"])).length /
    expectedCategories.length;

  const hasChainages = extractedDocs.some((d) => d.chainages.length > 0);
  const hasStructures = extractedDocs.some((d) => d.structures.length > 0);
  const hasParams = extractedDocs.some((d) => d.designParams.length > 0);
  const hasQuantities = extractedDocs.some((d) => d.quantities.length > 0);
  const hasTables = extractedDocs.some((d) => d.tables.length > 0);
  const signalCoverage =
    [hasChainages, hasStructures, hasParams, hasQuantities, hasTables].filter(Boolean).length / 5;

  const nonHeuristicRatio =
    extractedDocs.filter((d) => d.provider !== "heuristic").length /
    extractedDocs.length;

  const coverageFactor =
    0.25 + 0.75 * (0.4 * categoryCoverage + 0.4 * signalCoverage + 0.2 * nonHeuristicRatio);

  return Math.max(10, Math.min(100, Math.round(rawScore * coverageFactor)));
}

export async function runValidationPipeline(
  extractedDocs: ExtractedDocumentData[],
  emit?: (event: ValidationEvent) => void
): Promise<{
  observations: DraftObservation[];
  consistencyScore: number;
  severityCounts: Record<Severity, number>;
}> {
  const allDrafts: DraftObservation[] = [];

  emit?.({
    type: "status",
    stage: "completeness",
    message: "Checking NHAI DPR completeness matrix & missing sections…",
    progress: 15,
  });
  const completenessObs = await runCompletenessValidator(extractedDocs);
  for (const obs of completenessObs) {
    const normalized = { ...obs, severity: classifySeverity(obs) };
    allDrafts.push(normalized);
    emit?.({ type: "observation", observation: normalized });
  }

  emit?.({
    type: "status",
    stage: "technical",
    message: "Running IRC:73 / IRC:38 / IRC:SP:84 geometric & technical checks…",
    progress: 40,
  });
  const technicalObs = await runTechnicalValidator(extractedDocs);
  for (const obs of technicalObs) {
    const normalized = { ...obs, severity: classifySeverity(obs) };
    allDrafts.push(normalized);
    emit?.({ type: "observation", observation: normalized });
  }

  emit?.({
    type: "status",
    stage: "schedule",
    message: "Cross-validating Schedule A ↔ B ↔ C ↔ D & DPR Report…",
    progress: 70,
  });
  const scheduleObs = await runScheduleValidator(extractedDocs);
  for (const obs of scheduleObs) {
    const normalized = { ...obs, severity: classifySeverity(obs) };
    allDrafts.push(normalized);
    emit?.({ type: "observation", observation: normalized });
  }

  emit?.({
    type: "status",
    stage: "quantity",
    message: "Verifying BOQ quantities & cost arithmetic…",
    progress: 90,
  });
  const quantityObs = await runQuantityValidator(extractedDocs);
  for (const obs of quantityObs) {
    const normalized = { ...obs, severity: classifySeverity(obs) };
    allDrafts.push(normalized);
    emit?.({ type: "observation", observation: normalized });
  }

  const observations = deduplicateObservations(allDrafts);
  const severityCounts = computeSeverityCounts(observations);
  const consistencyScore = computeConsistencyScore(observations, extractedDocs);

  emit?.({
    type: "complete",
    observations,
    consistencyScore,
    severityCounts,
  });

  return { observations, consistencyScore, severityCounts };
}
