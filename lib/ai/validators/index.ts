import type { ExtractedDocumentData, Severity } from "@/lib/types";
import {
  formatChainageKm,
  type ParsedAlignmentData,
} from "@/lib/map/kmzParser";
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

export interface ValidationPipelineOptions {
  /** Optional map of fileName -> { [pageNumber]: pageText } for strict quote verification */
  pageTextsByDoc?: Record<string, Record<number, string>>;
  /** Optional parsed KMZ alignment for horizontal curve radius & length checks */
  alignmentData?: ParsedAlignmentData | null;
}

const IRC_MIN_RADIUS_BY_SPEED: Array<{ speed: number; absMinM: number }> = [
  { speed: 100, absMinM: 360 },
  { speed: 80, absMinM: 230 },
  { speed: 65, absMinM: 155 },
  { speed: 50, absMinM: 90 },
  { speed: 40, absMinM: 60 },
];

function inferDeclaredDesignSpeed(docs: ExtractedDocumentData[]): number {
  for (const doc of docs) {
    for (const dp of doc.designParams) {
      if (/design\s*speed|ruling\s*speed/i.test(dp.parameter)) {
        const m = dp.value.match(/(\d+(?:\.\d+)?)/);
        if (m) {
          const v = parseFloat(m[1]);
          if (v >= 40 && v <= 140) return v;
        }
      }
    }
  }
  return 100; // Default NH ruling speed
}

export function checkAlignmentCurvesAgainstDesignSpeed(
  alignment: ParsedAlignmentData,
  designSpeedKmh: number
): DraftObservation[] {
  const findings: DraftObservation[] = [];
  if (!alignment.horizontalCurves || alignment.horizontalCurves.length === 0) {
    return findings;
  }

  const tier =
    IRC_MIN_RADIUS_BY_SPEED.find((t) => designSpeedKmh >= t.speed) ??
    IRC_MIN_RADIUS_BY_SPEED[IRC_MIN_RADIUS_BY_SPEED.length - 1];

  for (const curve of alignment.horizontalCurves) {
    if (curve.minRadiusM < tier.absMinM) {
      findings.push({
        checkType: "technical",
        severity: curve.minRadiusM < tier.absMinM * 0.7 ? "critical" : "major",
        title: `KMZ horizontal curve radius (${curve.minRadiusM} m) below IRC:73 minimum at Km ${formatChainageKm(curve.startKm)}`,
        description: `Computed horizontal curve from Km ${formatChainageKm(curve.startKm)} to Km ${formatChainageKm(curve.endKm)} (length ${curve.lengthM} m, ${curve.direction} turn) has minimum radius ${curve.minRadiusM} m, below the ${tier.absMinM} m absolute minimum for ${designSpeedKmh} km/h design speed.`,
        sourceDoc: alignment.name || "Alignment KMZ",
        sourcePage: `Km ${formatChainageKm(curve.startKm)}–${formatChainageKm(curve.endKm)}`,
        extractedValue: `R = ${curve.minRadiusM} m (L = ${curve.lengthM} m)`,
        requiredValue: `Minimum ${tier.absMinM} m at ${designSpeedKmh} km/h`,
        codeReference: "IRC:73-1980 Table 5",
        evidenceQuote: `Km ${formatChainageKm(curve.startKm)} to Km ${formatChainageKm(curve.endKm)}: R_min=${curve.minRadiusM}m`,
        confidence: 92,
        suggestedAction: `Realign horizontal curve at Km ${formatChainageKm(curve.startKm)} to achieve ≥ ${tier.absMinM} m radius or post speed restriction signage.`,
      });
    } else if (curve.lengthM < 150) {
      findings.push({
        checkType: "technical",
        severity: "minor",
        title: `KMZ curve length (${curve.lengthM} m) below 150 m minimum at Km ${formatChainageKm(curve.startKm)}`,
        description: `Horizontal curve from Km ${formatChainageKm(curve.startKm)} to Km ${formatChainageKm(curve.endKm)} has length ${curve.lengthM} m (R_min = ${curve.minRadiusM} m), below the 150 m minimum curve length per IRC:38-1988 Sec 8.2.`,
        sourceDoc: alignment.name || "Alignment KMZ",
        sourcePage: `Km ${formatChainageKm(curve.startKm)}–${formatChainageKm(curve.endKm)}`,
        extractedValue: `L = ${curve.lengthM} m`,
        requiredValue: "Minimum 150 m curve length",
        codeReference: "IRC:38-1988 Sec 8.2",
        evidenceQuote: `Km ${formatChainageKm(curve.startKm)} to Km ${formatChainageKm(curve.endKm)}: L=${curve.lengthM}m`,
        confidence: 90,
        suggestedAction: "Increase curve length including spiral transitions to at least 150 m.",
      });
    }
  }

  return findings;
}

function parsePageNumber(sourcePage?: string): number | null {
  if (!sourcePage) return null;
  const m = sourcePage.match(/(\d+)/);
  return m ? parseInt(m[1], 10) : null;
}

function normalizeForMatch(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, " ").trim();
}

function extractSearchTokens(candidate: string): string[] {
  // Extract meaningful numeric or alphanumeric tokens (>= 2 chars) from extractedValue/quote
  const tokens = candidate.match(/[a-z0-9]+(?:[.,+:/-][a-z0-9]+)*/gi) ?? [];
  return tokens
    .map((t) => t.toLowerCase())
    .filter((t) => t.length >= 2 && !/^(page|km|ch|the|and|for|with|in|of|to)$/.test(t));
}

/**
 * "No quote, no finding": verifies that the finding's quote or extracted value
 * actually exists on the cited page (via raw page text or extracted page records).
 */
export function verifyObservationQuote(
  obs: DraftObservation,
  extractedDocs: ExtractedDocumentData[],
  pageTextsByDoc?: Record<string, Record<number, string>>
): boolean {
  // Completeness checks report *absent* documents/sections, and KMZ checks cite alignment coordinates
  if (obs.checkType === "completeness") return true;
  if (obs.codeReference === "IRC:73-1980 Table 5" && obs.sourcePage?.startsWith("Km ")) {
    return true;
  }
  if (obs.codeReference === "IRC:38-1988 Sec 8.2" && obs.sourcePage?.startsWith("Km ")) {
    return true;
  }

  // Cross-document schedule comparisons cite "DocA vs DocB"
  const primaryDocName = obs.sourceDoc.split(/\s+vs\s+/i)[0].trim();
  const pageNum = parsePageNumber(obs.sourcePage);
  const candidate = (obs.evidenceQuote || obs.extractedValue || "").trim();

  // Must have a cited value/quote unless it's a cross-doc summary check
  if (!candidate) return false;

  // 1. If raw page text is available for this document & page, verify against it
  const docPages = pageTextsByDoc?.[primaryDocName];
  if (docPages && pageNum !== null && docPages[pageNum]) {
    const pageNorm = normalizeForMatch(docPages[pageNum]);
    const quoteNorm = normalizeForMatch(candidate);
    if (pageNorm.includes(quoteNorm)) return true;

    const tokens = extractSearchTokens(candidate);
    if (tokens.length > 0 && tokens.some((tok) => pageNorm.includes(tok))) {
      return true;
    }
    return false;
  }

  // 2. Fallback: verify against extracted structured records on that doc & page
  const doc = extractedDocs.find((d) => d.fileName === primaryDocName);
  if (!doc) {
    // Allow cross-doc deterministic findings that reference known docs
    return obs.sourceDoc.includes(" vs ");
  }

  if (pageNum === null) {
    // Require a cited page for single-doc findings
    return false;
  }

  const pageCorpusParts: string[] = [];
  for (const p of doc.designParams) {
    if (p.pageNumber === pageNum) pageCorpusParts.push(`${p.parameter} ${p.value} ${p.unit ?? ""}`);
  }
  for (const s of doc.structures) {
    if (s.pageNumber === pageNum) pageCorpusParts.push(`${s.type} ${s.chainage} ${s.spanArrangement ?? ""} ${s.width ?? ""}`);
  }
  for (const c of doc.chainages) {
    if (c.pageNumber === pageNum) pageCorpusParts.push(`${c.startKm} ${c.endKm ?? ""} ${c.description}`);
  }
  for (const q of doc.quantities) {
    if (q.pageNumber === pageNum) pageCorpusParts.push(`${q.itemCode ?? ""} ${q.description} ${q.quantity ?? ""} ${q.rate ?? ""} ${q.amount ?? ""}`);
  }
  for (const t of doc.tables) {
    if (t.pageNumber === pageNum) pageCorpusParts.push(`${t.title ?? ""} ${t.headers.join(" ")} ${t.rows.flat().join(" ")}`);
  }

  const pageCorpus = normalizeForMatch(pageCorpusParts.join(" "));
  if (!pageCorpus) return false;

  const tokens = extractSearchTokens(candidate);
  return tokens.length > 0 && tokens.some((tok) => pageCorpus.includes(tok));
}

export async function runValidationPipeline(
  extractedDocs: ExtractedDocumentData[],
  emit?: (event: ValidationEvent) => void,
  options?: ValidationPipelineOptions
): Promise<{
  observations: DraftObservation[];
  consistencyScore: number;
  severityCounts: Record<Severity, number>;
}> {
  const allDrafts: DraftObservation[] = [];

  const pushVerified = (obs: DraftObservation, defaultConfidence: number) => {
    const withMeta: DraftObservation = {
      ...obs,
      severity: classifySeverity(obs),
      evidenceQuote: obs.evidenceQuote ?? obs.extractedValue,
      confidence: obs.confidence ?? defaultConfidence,
    };
    if (
      !verifyObservationQuote(
        withMeta,
        extractedDocs,
        options?.pageTextsByDoc
      )
    ) {
      return;
    }
    allDrafts.push(withMeta);
    emit?.({ type: "observation", observation: withMeta });
  };

  emit?.({
    type: "status",
    stage: "completeness",
    message: "Checking NHAI DPR completeness matrix & missing sections…",
    progress: 15,
  });
  const completenessObs = await runCompletenessValidator(extractedDocs);
  for (const obs of completenessObs) {
    pushVerified(obs, 95);
  }

  emit?.({
    type: "status",
    stage: "technical",
    message: "Running IRC:73 / IRC:38 / IRC:SP:84 geometric & technical checks…",
    progress: 40,
  });
  const technicalObs = await runTechnicalValidator(extractedDocs);
  for (const obs of technicalObs) {
    pushVerified(obs, 88);
  }

  if (options?.alignmentData) {
    const designSpeed = inferDeclaredDesignSpeed(extractedDocs);
    const kmzObs = checkAlignmentCurvesAgainstDesignSpeed(
      options.alignmentData,
      designSpeed
    );
    for (const obs of kmzObs) {
      pushVerified(obs, 92);
    }
  }

  emit?.({
    type: "status",
    stage: "schedule",
    message: "Cross-validating Schedule A ↔ B ↔ C ↔ D & DPR Report…",
    progress: 70,
  });
  const scheduleObs = await runScheduleValidator(extractedDocs);
  for (const obs of scheduleObs) {
    pushVerified(obs, 90);
  }

  emit?.({
    type: "status",
    stage: "quantity",
    message: "Verifying BOQ quantities & cost arithmetic…",
    progress: 90,
  });
  const quantityObs = await runQuantityValidator(extractedDocs);
  for (const obs of quantityObs) {
    pushVerified(obs, 92);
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
