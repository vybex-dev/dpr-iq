import type { ExtractedDocumentData, Observation } from "@/lib/types";
import rulesData from "./ircRulesData.json";

export const RULE_PACK_VERSION = "1.2-draft";

export type IRCStandard =
  | "IRC:73-1980"
  | "IRC:38-1988"
  | "IRC:SP:84-2019"
  | "IRC:5-2015"
  | "IRC:37-2018"
  | "MoRTH Spec 2013";

export type TerrainType = "plain" | "rolling" | "mountainous" | "steep";

export interface IRCRuleConditions {
  terrain?: TerrainType[];
  lanes?: number[];
  designSpeedKmh?: number[];
}

export interface IRCRuleOverride {
  /** Regex (case-insensitive) tested against the extracted parameter name. */
  whenName: string;
  min?: number;
  max?: number;
}

export interface IRCRule {
  standard: IRCStandard;
  clause: string;
  parameter: string;
  /** Hard limits: a violation is a non-compliance finding. */
  min?: number;
  max?: number;
  /** Soft limits: typical practice ranges. A breach is only an advisory. */
  softMin?: number;
  softMax?: number;
  unit: string;
  severity: Observation["severity"];
  requirement: string;
  keywords: string[];
  /** If any of these phrases appears in the parameter name, the rule does not apply. */
  excludeKeywords?: string[];
  /** Rule value is only valid for this design speed or higher (km/h). */
  speedBoundKmh?: number;
  /** Minimum value by design speed (km/h) – overrides `min` when a speed is known. */
  minBySpeed?: Record<string, number>;
  overrides?: IRCRuleOverride[];
  conditions?: IRCRuleConditions;
}

export const IRC_RULES: IRCRule[] = rulesData as IRCRule[];

export interface IRCCheckContext {
  terrain?: TerrainType;
  lanes?: number;
  designSpeedKmh?: number;
}

export type EvidenceKind = "source" | "derived" | "geometry";

export type DraftObservation = Omit<
  Observation,
  "id" | "projectId" | "createdAt" | "status"
> & {
  /**
   * source   – values quoted from the document; each number must exist on the cited page
   * derived  – computed from several extracted values (gap, total, arithmetic)
   * geometry – estimated from the alignment file
   * Internal only: stripped before observations are streamed or stored.
   */
  evidenceKind?: EvidenceKind;
  /** rule = deterministic engine, llm = model judgement (lower confidence). */
  origin?: "rule" | "llm";
};

/**
 * IRC:73 minimum horizontal curve radius (m) by design speed, plain & rolling
 * terrain. These are the *ruling minimum* radii (e = 7 %, f = 0.15). IRC:73
 * permits going down to the *absolute minimum* – the ruling radius of the next
 * lower speed tier – only where economy or site conditions require it.
 * Pending SME verification against the printed table.
 */
export const MIN_RADIUS_BY_SPEED: Array<{ speed: number; rulingM: number }> = [
  { speed: 100, rulingM: 360 },
  { speed: 80, rulingM: 230 },
  { speed: 65, rulingM: 155 },
  { speed: 50, rulingM: 90 },
  { speed: 40, rulingM: 60 },
];

export function radiusLimitsForSpeed(speedKmh: number): {
  tierSpeed: number;
  rulingM: number;
  absoluteM: number;
} {
  const idx = MIN_RADIUS_BY_SPEED.findIndex((t) => speedKmh >= t.speed);
  const i = idx === -1 ? MIN_RADIUS_BY_SPEED.length - 1 : idx;
  const tier = MIN_RADIUS_BY_SPEED[i];
  const lower = MIN_RADIUS_BY_SPEED[i + 1];
  return {
    tierSpeed: tier.speed,
    rulingM: tier.rulingM,
    absoluteM: lower ? lower.rulingM : tier.rulingM,
  };
}

// ─── text helpers ────────────────────────────────────────────────────────────

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchesKeywordWordBoundary(text: string, keyword: string): boolean {
  const pattern = escapeRegex(keyword.trim()).replace(/\\\s+|\\-/g, "[\\s-]+");
  const regex = new RegExp(`(?:^|[^a-z0-9])${pattern}(?:$|[^a-z0-9])`, "i");
  return regex.test(text);
}

type TerrainHint = TerrainType | "builtup";

function terrainHint(text: string): TerrainHint | undefined {
  if (/\b(steep)\b/i.test(text)) return "steep";
  if (/\b(mountainous|hilly|hill|ghat)\b/i.test(text)) return "mountainous";
  if (/\b(built[- ]?up|urban|town|city)\b/i.test(text)) return "builtup";
  return undefined;
}

// ─── value parsing ───────────────────────────────────────────────────────────

export interface ParsedRange {
  minVal: number;
  maxVal: number;
  inlineUnit?: string;
  /** "2 x 250" style values: not a single measurable quantity. */
  multiplier?: number;
  /** Extra measurements in the text (e.g. "60 m (45 m at built-up)") – unsafe to evaluate. */
  ambiguous?: boolean;
}

const UNIT_TOKEN = "[a-zA-Z%°/²^]+";

function cleanUnit(u?: string): string | undefined {
  if (!u) return undefined;
  const t = u.replace(/[^a-zA-Z%°/²^0-9:]/g, "").toLowerCase();
  return t || undefined;
}

export function parseValueRange(raw: string): ParsedRange | null {
  const cleaned = raw.replace(/(?<=\d),(?=\d)/g, "").trim();
  if (!cleaned) return null;

  // Gradient written "1 in 30" -> 3.333 %
  const inMatch = cleaned.match(/\b1\s*in\s*(\d+(?:\.\d+)?)\b/i);
  if (inMatch) {
    const denom = parseFloat(inMatch[1]);
    if (denom > 0) {
      const pct = (1 / denom) * 100;
      return { minVal: pct, maxVal: pct, inlineUnit: "%" };
    }
  }

  // Side slope "2H:1V", "2:1", "1V:2H"
  const hv = cleaned.match(/(\d+(?:\.\d+)?)\s*H?\s*:\s*1\s*V?\b/i);
  if (hv) {
    const h = parseFloat(hv[1]);
    return { minVal: h, maxVal: h, inlineUnit: "h:1v" };
  }
  const vh = cleaned.match(/\b1\s*V?\s*:\s*(\d+(?:\.\d+)?)\s*H?\b/i);
  if (vh) {
    const h = parseFloat(vh[1]);
    return { minVal: h, maxVal: h, inlineUnit: "h:1v" };
  }

  // Concrete grade "M30", "M 35"
  const grade = cleaned.match(/^\s*M\s*(\d{2,3})\b/);
  if (grade) {
    const mpa = parseFloat(grade[1]);
    return { minVal: mpa, maxVal: mpa, inlineUnit: "mpa" };
  }

  // Multiplier "2 x 250", "4 × 25.0 m"
  const mult = cleaned.match(/^\s*(\d+)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(.*)$/i);
  if (mult) {
    const per = parseFloat(mult[2]);
    return {
      minVal: per,
      maxVal: per,
      inlineUnit: cleanUnit(mult[3].match(new RegExp(`^${UNIT_TOKEN}`))?.[0]),
      multiplier: parseFloat(mult[1]),
      ambiguous: true,
    };
  }

  let result: ParsedRange | null = null;
  let consumed = 0;

  // Range "2.0 - 2.5 %", "2.5% - 3%", "30 to 50 mm"
  const range = cleaned.match(
    new RegExp(
      `(\\d+(?:\\.\\d+)?)\\s*(${UNIT_TOKEN})?\\s*(?:-|–|—|\\bto\\b)\\s*(\\d+(?:\\.\\d+)?)\\s*(${UNIT_TOKEN})?`,
      "i"
    )
  );
  if (range && range.index !== undefined) {
    const a = parseFloat(range[1]);
    const b = parseFloat(range[3]);
    result = {
      minVal: Math.min(a, b),
      maxVal: Math.max(a, b),
      inlineUnit: cleanUnit(range[4] ?? range[2]),
    };
    consumed = range.index + range[0].length;
  } else {
    const single = cleaned.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${UNIT_TOKEN})?`));
    if (!single || single.index === undefined) return null;
    const val = parseFloat(single[1]);
    result = { minVal: val, maxVal: val, inlineUnit: cleanUnit(single[2]) };
    consumed = single.index + single[0].length;
  }

  // A second measurement in the leftover text makes the value ambiguous.
  const rest = cleaned.slice(consumed);
  if (/\d+(?:\.\d+)?\s*(?:mm|cm|km\/?h|kmph|kph|km|m|%)(?![a-z])/i.test(rest)) {
    result.ambiguous = true;
  }
  return result;
}

/** Width such as "2 x 12.0 m" -> 12.0 per carriageway; returns metres or null. */
export function parseWidthMeters(raw: string): number | null {
  const parsed = parseValueRange(raw);
  if (!parsed) return null;
  if (parsed.ambiguous && parsed.multiplier === undefined) return null;
  return convertValueToRuleUnit(parsed.maxVal, parsed.inlineUnit, "m");
}

function canonicalUnit(raw?: string): string {
  if (!raw) return "";
  const u = raw.trim().toLowerCase().replace(/\s+/g, "");
  if (u === "kmph" || u === "kph" || u === "km/hr" || u === "km/h") return "km/h";
  if (u === "percent" || u === "pct" || u === "%") return "%";
  if (u === "n/mm2" || u === "n/mm²" || u === "mpa") return "mpa";
  if (u === "yr" || u === "yrs" || u === "year" || u === "years") return "years";
  if (u === "metre" || u === "metres" || u === "meter" || u === "meters" || u === "mtr" || u === "m") return "m";
  if (u === "millimetre" || u === "millimetres" || u === "mm") return "mm";
  if (u === "centimetre" || u === "centimetres" || u === "cm") return "cm";
  if (u === "kilometre" || u === "kilometres" || u === "km") return "km";
  if (u === "m/s3" || u === "m/s³" || u === "m/s^3") return "m/s^3";
  return u;
}

const LENGTH_TO_M: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, km: 1000 };

export function convertValueToRuleUnit(
  value: number,
  fromRaw: string | undefined,
  ruleUnitRaw: string
): number | null {
  const target = canonicalUnit(ruleUnitRaw);
  const source = canonicalUnit(fromRaw);

  if (!source || source === target) return value;
  if (source in LENGTH_TO_M && target in LENGTH_TO_M) {
    return (value * LENGTH_TO_M[source]) / LENGTH_TO_M[target];
  }
  if (source === "ratio" && target === "%") return value * 100;
  if (source === "%" && target === "ratio") return value / 100;
  return null;
}

// ─── context ─────────────────────────────────────────────────────────────────

const SPEED_PARAM = /design speed|ruling speed/i;

/** Design speed declared in the documents, ignoring reduced-speed (hilly / built-up) stretches. */
export function inferDesignSpeed(docs: ExtractedDocumentData[]): {
  speedKmh?: number;
  source: "extracted" | "none";
} {
  const speeds: number[] = [];
  for (const doc of docs) {
    for (const p of doc.designParams) {
      if (!SPEED_PARAM.test(p.parameter)) continue;
      if (terrainHint(`${p.parameter} ${p.chainageRange ?? ""}`)) continue;
      const parsed = parseValueRange(p.value);
      if (!parsed || parsed.ambiguous) continue;
      const v = convertValueToRuleUnit(parsed.maxVal, p.unit?.trim() || parsed.inlineUnit, "km/h");
      if (v !== null && v >= 40 && v <= 140) speeds.push(v);
    }
  }
  if (speeds.length === 0) return { source: "none" };
  return { speedKmh: Math.max(...speeds), source: "extracted" };
}

function inferCheckContext(docs: ExtractedDocumentData[]): IRCCheckContext {
  const ctx: IRCCheckContext = {};
  const corpus = docs
    .map((d) => `${d.fileName} ${d.summary}`)
    .join(" ")
    .toLowerCase();

  if (/\bsteep\b/.test(corpus)) ctx.terrain = "steep";
  else if (/\bmountainous\b|\bhilly\b/.test(corpus)) ctx.terrain = "mountainous";
  else if (/\brolling\b/.test(corpus)) ctx.terrain = "rolling";
  else if (/\bplain\b/.test(corpus)) ctx.terrain = "plain";

  const laneMatch = corpus.match(/\b(2|4|6|8)\s*-?\s*lan(?:e|ing)\b/);
  if (laneMatch) ctx.lanes = parseInt(laneMatch[1], 10);

  const speed = inferDesignSpeed(docs);
  if (speed.speedKmh !== undefined) ctx.designSpeedKmh = speed.speedKmh;
  return ctx;
}

function matchesConditions(
  conditions: IRCRuleConditions | undefined,
  ctx: IRCCheckContext
): boolean {
  if (!conditions) return true;
  if (conditions.terrain && ctx.terrain && !conditions.terrain.includes(ctx.terrain)) return false;
  if (conditions.lanes && ctx.lanes && !conditions.lanes.includes(ctx.lanes)) return false;
  if (
    conditions.designSpeedKmh &&
    ctx.designSpeedKmh &&
    !conditions.designSpeedKmh.includes(ctx.designSpeedKmh)
  ) {
    return false;
  }
  return true;
}

// ─── rule selection ──────────────────────────────────────────────────────────

/** Rules whose keywords match the parameter; only the most specific keyword wins. */
export function selectRulesForParameter(name: string): IRCRule[] {
  const hits: Array<{ rule: IRCRule; len: number }> = [];
  for (const rule of IRC_RULES) {
    if (rule.excludeKeywords?.some((kw) => matchesKeywordWordBoundary(name, kw))) continue;
    let best = 0;
    for (const kw of rule.keywords) {
      if (matchesKeywordWordBoundary(name, kw)) best = Math.max(best, kw.length);
    }
    if (best > 0) hits.push({ rule, len: best });
  }
  if (hits.length === 0) return [];
  const top = Math.max(...hits.map((h) => h.len));
  return hits.filter((h) => h.len === top).map((h) => h.rule);
}

const SEVERITY_RANK: Observation["severity"][] = ["critical", "major", "minor", "advisory"];
function capSeverity(
  sev: Observation["severity"],
  cap: Observation["severity"]
): Observation["severity"] {
  return SEVERITY_RANK.indexOf(sev) < SEVERITY_RANK.indexOf(cap) ? cap : sev;
}

export interface SkippedParameter {
  docName: string;
  parameter: string;
  value: string;
  pageNumber: number;
  reason: "ambiguous-value" | "unit-mismatch";
}

export interface IRCCheckResult {
  findings: DraftObservation[];
  skipped: SkippedParameter[];
}

export function runDeterministicIRCChecksDetailed(
  docs: ExtractedDocumentData[],
  contextOverride?: IRCCheckContext
): IRCCheckResult {
  const findings: DraftObservation[] = [];
  const skipped: SkippedParameter[] = [];
  const ctx = { ...inferCheckContext(docs), ...contextOverride };

  for (const doc of docs) {
    // 1. Extracted design parameters vs the rule pack
    for (const param of doc.designParams) {
      // Existing-condition values describe what is on the ground, not what is designed.
      if (/\bexisting\b/i.test(param.parameter)) continue;

      const rules = selectRulesForParameter(param.parameter).filter((r) =>
        matchesConditions(r.conditions, ctx)
      );
      if (rules.length === 0) continue;

      const parsed = parseValueRange(param.value);
      if (!parsed) continue;
      if (parsed.ambiguous) {
        skipped.push({
          docName: doc.fileName,
          parameter: param.parameter,
          value: `${param.value} ${param.unit ?? ""}`.trim(),
          pageNumber: param.pageNumber,
          reason: "ambiguous-value",
        });
        continue;
      }

      const sourceUnit = param.unit?.trim() || parsed.inlineUnit;
      const hint = terrainHint(`${param.parameter} ${param.chainageRange ?? ""}`);
      const nameSpeed = param.parameter.match(/(\d{2,3})\s*(?:km\/?h|kmph|kph)/i);
      const paramSpeed = nameSpeed ? parseFloat(nameSpeed[1]) : ctx.designSpeedKmh;

      for (const rule of rules) {
        // Plain/rolling rules do not apply to hilly, steep or built-up stretches.
        if (hint && rule.conditions?.terrain && !rule.conditions.terrain.includes(hint as TerrainType)) {
          continue;
        }

        let speedAssumed = false;
        let min = rule.min;
        if (rule.minBySpeed) {
          const speed = paramSpeed ?? 100;
          speedAssumed = paramSpeed === undefined;
          const keys = Object.keys(rule.minBySpeed).map(Number).sort((a, b) => b - a);
          const key = keys.find((k) => speed >= k) ?? keys[keys.length - 1];
          min = rule.minBySpeed[String(key)];
        } else if (rule.speedBoundKmh !== undefined) {
          if (paramSpeed !== undefined && paramSpeed < rule.speedBoundKmh) continue;
          speedAssumed = paramSpeed === undefined;
        }

        let max = rule.max;
        for (const ov of rule.overrides ?? []) {
          if (new RegExp(ov.whenName, "i").test(param.parameter)) {
            if (ov.min !== undefined) min = ov.min;
            if (ov.max !== undefined) max = ov.max;
          }
        }

        const normMin = convertValueToRuleUnit(parsed.minVal, sourceUnit, rule.unit);
        const normMax = convertValueToRuleUnit(parsed.maxVal, sourceUnit, rule.unit);
        if (normMin === null || normMax === null) {
          skipped.push({
            docName: doc.fileName,
            parameter: param.parameter,
            value: `${param.value} ${param.unit ?? ""}`.trim(),
            pageNumber: param.pageNumber,
            reason: "unit-mismatch",
          });
          continue;
        }

        // A declared range is non-compliant if any part of it lies outside the permitted band.
        const violatedMin = min !== undefined && normMin < min;
        const violatedMax = max !== undefined && normMax > max;
        const softMin = !violatedMin && rule.softMin !== undefined && normMin < rule.softMin;
        const softMax = !violatedMax && rule.softMax !== undefined && normMax > rule.softMax;
        if (!violatedMin && !violatedMax && !softMin && !softMax) continue;

        const hard = violatedMin || violatedMax;
        const below = violatedMin || softMin;
        const assumedNote = speedAssumed
          ? ` Evaluated at an assumed 100 km/h design speed because none was extracted.`
          : "";
        const requirement =
          rule.minBySpeed && min !== undefined
            ? `Minimum ${min} m at the declared design speed (${rule.requirement})`
            : rule.requirement;

        findings.push({
          checkType: "technical",
          severity: hard
            ? speedAssumed
              ? capSeverity(rule.severity, "major")
              : rule.severity
            : "advisory",
          title: hard
            ? `${rule.parameter} ${below ? "below" : "exceeding"} ${rule.standard} threshold`
            : `${rule.parameter} outside typical range (${rule.standard})`,
          description: `Extracted "${param.parameter}" value (${param.value} ${
            param.unit ?? ""
          }) in ${doc.fileName} ${
            hard ? "does not satisfy" : "is outside the typical range of"
          } ${rule.clause} (${requirement}).${assumedNote}${
            param.chainageRange ? ` Applies at ${param.chainageRange}.` : ""
          }`.replace(/\s+\)/g, ")"),
          sourceDoc: doc.fileName,
          sourcePage: `Page ${param.pageNumber}`,
          extractedValue: `${param.value} ${param.unit ?? ""}`.trim(),
          requiredValue: requirement,
          codeReference: rule.clause,
          suggestedAction: hard
            ? `Verify design calculations at ${
                param.chainageRange || "affected stretch"
              } and revise parameter to meet ${rule.clause}.`
            : `Confirm the value is intentional and documented for ${
                param.chainageRange || "the affected stretch"
              }.`,
          evidenceKind: "source",
          origin: "rule",
        });
      }
    }

    // 2. Structure width checks (IRC:5-2015)
    for (const st of doc.structures) {
      if (!st.width) continue;
      if (/\bexisting\b/i.test(`${st.type} ${st.width}`)) continue;
      if (/foot|pedestrian|skywalk|subway|culvert|\bpup\b|cattle/i.test(st.type)) continue;
      const isBridge =
        matchesKeywordWordBoundary(st.type, "bridge") ||
        matchesKeywordWordBoundary(st.type, "rob") ||
        matchesKeywordWordBoundary(st.type, "flyover");
      if (!isBridge) continue;

      const widthM = parseWidthMeters(st.width);
      if (widthM === null || widthM >= 7.5) continue;

      findings.push({
        checkType: "technical",
        severity: "critical",
        title: `Bridge deck width below IRC:5-2015 minimum at ${st.chainage}`,
        description: `${st.type} at ${st.chainage} specifies width ${st.width}, which is below the 7.5 m minimum carriageway width per IRC:5-2015 Sec 112.1.`,
        sourceDoc: doc.fileName,
        sourcePage: `Page ${st.pageNumber}`,
        extractedValue: st.width,
        requiredValue: "Minimum 7.5 m per 2-lane carriageway",
        codeReference: "IRC:5-2015 Sec 112.1",
        suggestedAction: `Widen ${st.type} deck at ${st.chainage} to at least 7.5 m (or 12.0 m overall with crash barriers).`,
        evidenceKind: "source",
        origin: "rule",
      });
    }
  }

  return { findings, skipped };
}

/**
 * Findings plus, per document, one advisory listing parameters the engine
 * recognised but could not check safely (ambiguous or unit-incompatible values).
 */
export function runDeterministicIRCChecks(
  docs: ExtractedDocumentData[],
  contextOverride?: IRCCheckContext
): DraftObservation[] {
  const { findings, skipped } = runDeterministicIRCChecksDetailed(docs, contextOverride);

  const byDoc = new Map<string, SkippedParameter[]>();
  for (const s of skipped) {
    const list = byDoc.get(s.docName) ?? [];
    list.push(s);
    byDoc.set(s.docName, list);
  }
  for (const [docName, list] of byDoc) {
    const first = list[0];
    const sample = list
      .slice(0, 4)
      .map((s) => `${s.parameter} = ${s.value} (p.${s.pageNumber})`)
      .join("; ");
    findings.push({
      checkType: "technical",
      severity: "advisory",
      title: `${list.length} design parameter${list.length > 1 ? "s" : ""} need manual IRC check in ${docName}`,
      description: `The values could not be machine-checked because they contain several measurements or incompatible units: ${sample}${
        list.length > 4 ? "; …" : ""
      }.`,
      sourceDoc: docName,
      sourcePage: `Page ${first.pageNumber}`,
      extractedValue: first.value,
      requiredValue: "Single, unit-consistent value per stretch",
      codeReference: "Rule pack " + RULE_PACK_VERSION,
      suggestedAction: "Have a reviewing engineer check these parameters manually.",
      evidenceKind: "source",
      origin: "rule",
    });
  }
  return findings;
}
