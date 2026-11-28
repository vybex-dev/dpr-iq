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
    const key = `${normalized.checkType}::${normalized.title
      .toLowerCase()
      .trim()}::${normalized.sourceDoc.toLowerCase().trim()}`;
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

export function computeConsistencyScore(items: DraftObservation[]): number {
  if (items.length === 0) return 100;
  const counts = computeSeverityCounts(items);
  const penalty =
    counts.critical * 12 +
    counts.major * 6 +
    counts.minor * 2 +
    counts.advisory * 0.5;
  return Math.max(15, Math.min(100, Math.round(100 - penalty)));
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
  const consistencyScore = computeConsistencyScore(observations);

  emit?.({
    type: "complete",
    observations,
    consistencyScore,
    severityCounts,
  });

  return { observations, consistencyScore, severityCounts };
}
