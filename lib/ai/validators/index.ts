import type { ExtractedDocumentData, Severity } from "@/lib/types";
import {
  formatChainageKm,
  type ParsedAlignmentData,
} from "@/lib/map/kmzParser";
import {
  inferDesignSpeed,
  radiusLimitsForSpeed,
  type DraftObservation,
} from "./ircRules";
import { allNumbersGrounded, chainageInText, normalizeNumeric } from "@/lib/ai/grounding";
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
      /** Findings discarded because their quote could not be found in the source. */
      droppedUnverified?: number;
      warnings?: string[];
    };

const VALID_SEVERITIES = new Set<Severity>([
  "critical",
  "major",
  "minor",
  "advisory",
]);

function hasWord(text: string, word: string): boolean {
  return new RegExp(`(?<![a-z0-9])${word}(?![a-z0-9])`, "i").test(text);
}

export function classifySeverity(obs: DraftObservation): Severity {
  if (VALID_SEVERITIES.has(obs.severity)) return obs.severity;
  const text = `${obs.title} ${obs.description}`;
  if (hasWord(text, "safety") || hasWord(text, "irc") || /missing required/i.test(text))
    return "critical";
  if (hasWord(text, "mismatch") || hasWord(text, "discrepancy") || hasWord(text, "variance"))
    return "major";
  if (hasWord(text, "incomplete") || hasWord(text, "tbd")) return "minor";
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
  // Hyperbolic decay: always strictly ordered (more findings => lower score), never saturates at a floor.
  const rawScore = Math.max(2, Math.min(100, 100 / (1 + penalty / 60)));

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

  return Math.max(1, Math.min(100, Math.round(rawScore * coverageFactor)));
}

export interface ValidationPipelineOptions {
  /** Optional map of fileName -> { [pageNumber]: pageText } for strict quote verification */
  pageTextsByDoc?: Record<string, Record<number, string>>;
  /** Optional parsed KMZ alignment for horizontal curve radius & length checks */
  alignmentData?: ParsedAlignmentData | null;
}

export interface AlignmentCheckOptions {
  /** True when no design speed was found in the documents and 100 km/h was assumed. */
  speedAssumed?: boolean;
}

/**
 * Horizontal-curve screening from the alignment file. Radii are *estimated* by
 * fitting circles through polyline vertices, so every finding is an estimate:
 * confidence is capped, severity is capped when the design speed is assumed,
 * and radii between the absolute and ruling minimum are only advisories.
 */
export function checkAlignmentCurvesAgainstDesignSpeed(
  alignment: ParsedAlignmentData,
  designSpeedKmh: number,
  opts: AlignmentCheckOptions = {}
): DraftObservation[] {
  const findings: DraftObservation[] = [];
  if (!alignment.horizontalCurves || alignment.horizontalCurves.length === 0) {
    return findings;
  }

  const lim = radiusLimitsForSpeed(designSpeedKmh);
  const assumed = !!opts.speedAssumed;
  const speedNote = assumed
    ? ` No design speed was found in the uploaded documents, so ${designSpeedKmh} km/h was assumed.`
    : "";
  const docName = alignment.name || "Alignment KMZ";
  const kmLabel = (c: { startKm: number; endKm: number }) =>
    `Km ${formatChainageKm(c.startKm)}–${formatChainageKm(c.endKm)}`;

  const belowRuling: typeof alignment.horizontalCurves = [];
  const short: typeof alignment.horizontalCurves = [];

  for (const curve of alignment.horizontalCurves) {
    if (curve.minRadiusM < lim.absoluteM) {
      const cap: Severity = assumed ? "minor" : "major";
      const sev: Severity =
        !assumed && curve.minRadiusM < lim.absoluteM * 0.7 ? "critical" : cap;
      findings.push({
        checkType: "technical",
        severity: sev,
        title: `Estimated curve radius (~${curve.minRadiusM} m) below absolute minimum at Km ${formatChainageKm(curve.startKm)}`,
        description: `Radius estimated from the alignment polyline between Km ${formatChainageKm(curve.startKm)} and Km ${formatChainageKm(curve.endKm)} (length ${curve.lengthM} m, ${curve.direction} turn) is ~${curve.minRadiusM} m, below the ${lim.absoluteM} m absolute minimum for the ${lim.tierSpeed} km/h tier (IRC:73, plain/rolling terrain).${speedNote} Polyline-based estimates can understate radius; confirm against the design alignment sheets.`,
        sourceDoc: docName,
        sourcePage: kmLabel(curve),
        extractedValue: `R ≈ ${curve.minRadiusM} m (L = ${curve.lengthM} m)`,
        requiredValue: `≥ ${lim.absoluteM} m absolute minimum (${lim.rulingM} m ruling) at ${designSpeedKmh} km/h`,
        codeReference: "IRC:73-1980 Table 5",
        evidenceQuote: `${kmLabel(curve)}: R_min=${curve.minRadiusM}m`,
        confidence: 60,
        suggestedAction: `Check the design radius at Km ${formatChainageKm(curve.startKm)} on the plan & profile sheets; realign or justify with a speed restriction.`,
        evidenceKind: "geometry",
        origin: "rule",
      });
    } else if (curve.minRadiusM < lim.rulingM) {
      belowRuling.push(curve);
    }
    if (curve.lengthM < 150) short.push(curve);
  }

  if (belowRuling.length > 0) {
    const first = belowRuling[0];
    const sample = belowRuling
      .slice(0, 5)
      .map((c) => `Km ${formatChainageKm(c.startKm)} (~${c.minRadiusM} m)`)
      .join(", ");
    findings.push({
      checkType: "technical",
      severity: "advisory",
      title: `${belowRuling.length} estimated curve${belowRuling.length > 1 ? "s" : ""} below the ${lim.rulingM} m ruling minimum radius`,
      description: `Estimated radii of ${lim.absoluteM}–${lim.rulingM} m are allowed only as an absolute minimum where site conditions justify it (IRC:73). Affected: ${sample}${belowRuling.length > 5 ? ", …" : ""}.${speedNote}`,
      sourceDoc: docName,
      sourcePage: kmLabel(first),
      extractedValue: `R ≈ ${first.minRadiusM} m`,
      requiredValue: `Ruling minimum ${lim.rulingM} m at ${designSpeedKmh} km/h`,
      codeReference: "IRC:73-1980 Table 5",
      evidenceQuote: `${kmLabel(first)}: R_min=${first.minRadiusM}m`,
      confidence: 55,
      suggestedAction: "Confirm these curves are deliberate absolute-minimum cases with documented justification.",
      evidenceKind: "geometry",
      origin: "rule",
    });
  }

  if (short.length > 0) {
    const first = short[0];
    findings.push({
      checkType: "technical",
      severity: "advisory",
      title: `${short.length} estimated curve${short.length > 1 ? "s" : ""} shorter than 150 m`,
      description: `Curve lengths computed from the polyline are below 150 m at ${short
        .slice(0, 5)
        .map((c) => `Km ${formatChainageKm(c.startKm)} (${c.lengthM} m)`)
        .join(", ")}${short.length > 5 ? ", …" : ""}. Polyline vertices make short arcs unreliable; verify on the design sheets.`,
      sourceDoc: docName,
      sourcePage: kmLabel(first),
      extractedValue: `L = ${first.lengthM} m`,
      requiredValue: "Minimum curve length per applicable IRC clause (verify)",
      codeReference: "IRC:38-1988 Sec 8.2",
      evidenceQuote: `${kmLabel(first)}: L=${first.lengthM}m`,
      confidence: 50,
      suggestedAction: "Verify curve lengths including spiral transitions on the plan sheets.",
      evidenceKind: "geometry",
      origin: "rule",
    });
  }

  return findings;
}

function parsePageNumber(sourcePage?: string): number | null {
  if (!sourcePage) return null;
  const m = sourcePage.match(/(\d+)/);
  return m ? parseInt(m[1], 10) : null;
}

function normalizeForMatch(raw: string): string {
  return normalizeNumeric(raw).toLowerCase().replace(/\s+/g, " ").trim();
}

const CHAINAGE_RE = /\d{1,4}\s*\+\s*\d{3}/g;
const STOP = /^(page|km|ch|the|and|for|with|in|of|to|from|at|is|are|per|min|max)$/;

/** Does `candidate` (quote or extracted value) occur in `haystack`? All numbers and chainages must match. */
function candidateSupported(candidate: string, haystack: string): boolean {
  const hay = normalizeForMatch(haystack);
  const cand = normalizeForMatch(candidate);
  if (!cand) return false;
  if (hay.includes(cand)) return true;

  const chainages = candidate.match(CHAINAGE_RE) ?? [];
  if (!chainages.every((c) => chainageInText(c, haystack))) return false;
  const rest = candidate.replace(CHAINAGE_RE, " ");

  if (/\d/.test(rest)) {
    if (!allNumbersGrounded(rest, haystack)) return false;
  } else if (chainages.length === 0) {
    // No numbers at all: every substantive word must be present
    const words = (rest.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((w) => !STOP.test(w));
    if (words.length === 0) return false;
    return words.every((w) => hay.includes(w));
  }
  return true;
}

export type EvidenceLevel = "verified" | "record-only" | "failed";

/**
 * "No quote, no finding": the cited quote/value must exist on the cited page.
 *  - verified    : found in the raw page text
 *  - record-only : raw text unavailable; matched only against extracted records (weaker)
 *  - failed      : not supported
 */
export function assessObservationEvidence(
  obs: DraftObservation,
  extractedDocs: ExtractedDocumentData[],
  pageTextsByDoc?: Record<string, Record<number, string>>
): EvidenceLevel {
  // Completeness checks report *absent* documents/sections
  if (obs.checkType === "completeness") return "verified";
  // Alignment findings cite coordinates in the KMZ, not a document page
  if (obs.evidenceKind === "geometry") return "verified";

  const docNames = obs.sourceDoc.split(/\s+vs\s+/i).map((n) => n.trim());

  // Derived values (gaps, totals, cross-document differences) are not quoted text:
  // the documents they derive from must exist.
  if (obs.evidenceKind === "derived") {
    const known = docNames.every((n) => extractedDocs.some((d) => d.fileName === n));
    return known ? "verified" : "failed";
  }

  const primaryDocName = docNames[0];
  const pageNum = parsePageNumber(obs.sourcePage);
  const candidate = (obs.evidenceQuote || obs.extractedValue || "").trim();
  if (!candidate || pageNum === null) return "failed";

  const docPages = pageTextsByDoc?.[primaryDocName];
  if (docPages) {
    const text = docPages[pageNum];
    // Page text is available for this document: it is the only acceptable evidence.
    return text !== undefined && candidateSupported(candidate, text) ? "verified" : "failed";
  }

  // No raw text for this document (e.g. extraction loaded from cache): fall back to the
  // structured records of that page, flagged as weaker evidence.
  const doc = extractedDocs.find((d) => d.fileName === primaryDocName);
  if (!doc) return "failed";

  const parts: string[] = [];
  for (const p of doc.designParams) {
    if (p.pageNumber === pageNum) parts.push(`${p.parameter} ${p.value} ${p.unit ?? ""} ${p.chainageRange ?? ""}`);
  }
  for (const s of doc.structures) {
    if (s.pageNumber === pageNum) parts.push(`${s.type} ${s.chainage} ${s.spanArrangement ?? ""} ${s.width ?? ""}`);
  }
  for (const c of doc.chainages) {
    if (c.pageNumber === pageNum) parts.push(`${c.startKm} ${c.endKm ?? ""} ${c.description}`);
  }
  for (const q of doc.quantities) {
    if (q.pageNumber === pageNum) parts.push(`${q.itemCode ?? ""} ${q.description} ${q.quantity ?? ""} ${q.rate ?? ""} ${q.amount ?? ""}`);
  }
  for (const t of doc.tables) {
    if (t.pageNumber === pageNum) parts.push(`${t.title ?? ""} ${t.headers.join(" ")} ${t.rows.flat().join(" ")}`);
  }
  const corpus = parts.join(" ");
  if (!corpus.trim()) return "failed";
  return candidateSupported(candidate, corpus) ? "record-only" : "failed";
}

export function verifyObservationQuote(
  obs: DraftObservation,
  extractedDocs: ExtractedDocumentData[],
  pageTextsByDoc?: Record<string, Record<number, string>>
): boolean {
  return assessObservationEvidence(obs, extractedDocs, pageTextsByDoc) !== "failed";
}

/** Confidence reflects how the finding was produced, not a constant. */
function confidenceFor(obs: DraftObservation, level: EvidenceLevel, fallback: number): number {
  let base: number;
  if (obs.origin === "llm") base = 65;
  else if (obs.evidenceKind === "geometry") base = 60;
  else if (obs.evidenceKind === "derived") base = 82;
  else if (obs.origin === "rule") base = 90;
  else base = fallback;
  let c = Math.min(obs.confidence ?? base, base);
  if (level === "record-only") c = Math.min(c, 70);
  return c;
}

export async function runValidationPipeline(
  extractedDocs: ExtractedDocumentData[],
  emit?: (event: ValidationEvent) => void,
  options?: ValidationPipelineOptions
): Promise<{
  observations: DraftObservation[];
  consistencyScore: number;
  severityCounts: Record<Severity, number>;
  droppedUnverified: number;
  warnings: string[];
}> {
  const allDrafts: DraftObservation[] = [];
  const warnings: string[] = [];
  let droppedUnverified = 0;

  const pushVerified = (obs: DraftObservation, defaultConfidence: number) => {
    const level = assessObservationEvidence(obs, extractedDocs, options?.pageTextsByDoc);
    if (level === "failed") {
      droppedUnverified++;
      return;
    }
    const withMeta: DraftObservation = {
      ...obs,
      severity: classifySeverity(obs),
      evidenceQuote: obs.evidenceQuote ?? obs.extractedValue,
      confidence: confidenceFor(obs, level, defaultConfidence),
    };
    allDrafts.push(withMeta);
    emit?.({ type: "observation", observation: withMeta });
  };

  for (const d of extractedDocs) {
    if (d.extractionWarnings?.length) {
      for (const w of d.extractionWarnings) warnings.push(`${d.fileName}: ${w}`);
    }
  }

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
    const speed = inferDesignSpeed(extractedDocs);
    const kmzObs = checkAlignmentCurvesAgainstDesignSpeed(
      options.alignmentData,
      speed.speedKmh ?? 100,
      { speedAssumed: speed.source === "none" }
    );
    for (const obs of kmzObs) {
      pushVerified(obs, 60);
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
    pushVerified(obs, 85);
  }

  emit?.({
    type: "status",
    stage: "quantity",
    message: "Verifying BOQ quantities & cost arithmetic…",
    progress: 90,
  });
  const quantityObs = await runQuantityValidator(extractedDocs);
  for (const obs of quantityObs) {
    pushVerified(obs, 85);
  }

  const observations = deduplicateObservations(allDrafts);
  const severityCounts = computeSeverityCounts(observations);
  const consistencyScore = computeConsistencyScore(observations, extractedDocs);

  emit?.({
    type: "complete",
    observations,
    consistencyScore,
    severityCounts,
    droppedUnverified,
    warnings,
  });

  return { observations, consistencyScore, severityCounts, droppedUnverified, warnings };
}
