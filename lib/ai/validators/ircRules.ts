import type { ExtractedDocumentData, Observation } from "@/lib/types";
import rulesData from "./ircRulesData.json";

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

export interface IRCRule {
  standard: IRCStandard;
  clause: string;
  parameter: string;
  min?: number;
  max?: number;
  unit: string;
  severity: Observation["severity"];
  requirement: string;
  keywords: string[];
  conditions?: IRCRuleConditions;
}

export const IRC_RULES: IRCRule[] = rulesData as IRCRule[];

export interface IRCCheckContext {
  terrain?: TerrainType;
  lanes?: number;
  designSpeedKmh?: number;
}

export type DraftObservation = Omit<
  Observation,
  "id" | "projectId" | "createdAt" | "status"
>;

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesKeywordWordBoundary(text: string, keyword: string): boolean {
  const pattern = escapeRegex(keyword.trim()).replace(/\\\s+|\\-/g, "[\\s-]+");
  const regex = new RegExp(`(?:^|[^a-z0-9])${pattern}(?:$|[^a-z0-9])`, "i");
  return regex.test(text);
}

interface ParsedRange {
  minVal: number;
  maxVal: number;
  inlineUnit?: string;
}

function parseValueRange(raw: string): ParsedRange | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;

  // Handle "1 in N" gradient notation (e.g. "1 in 30" -> 3.333%)
  const ratioMatch = cleaned.match(/\b1\s*(?:in|:)\s*(\d+(?:\.\d+)?)\b/i);
  if (ratioMatch) {
    const denom = parseFloat(ratioMatch[1]);
    if (denom > 0) {
      const pct = (1 / denom) * 100;
      return { minVal: pct, maxVal: pct, inlineUnit: "%" };
    }
  }

  // Handle concrete grade notation (e.g. "M30", "M 35")
  const gradeMatch = cleaned.match(/\bM\s*(\d{2,3})\b/);
  if (gradeMatch && !/km|mm|m\b/i.test(cleaned)) {
    const mpa = parseFloat(gradeMatch[1]);
    return { minVal: mpa, maxVal: mpa, inlineUnit: "mpa" };
  }

  // Handle explicit numeric range: "2.0 - 2.5", "30 to 50", "80–100"
  const rangeMatch = cleaned.match(
    /(\d+(?:\.\d+)?)\s*(?:-|–|—|\bto\b)\s*(\d+(?:\.\d+)?)\s*([a-zA-Z%°/²^0-9:-]+)?/i
  );
  if (rangeMatch) {
    const a = parseFloat(rangeMatch[1]);
    const b = parseFloat(rangeMatch[2]);
    return {
      minVal: Math.min(a, b),
      maxVal: Math.max(a, b),
      inlineUnit: rangeMatch[3]?.toLowerCase(),
    };
  }

  // Single numeric value + optional inline unit
  const singleMatch = cleaned.match(
    /(\d+(?:\.\d+)?)\s*([a-zA-Z%°/²^0-9:-]+)?/
  );
  if (!singleMatch) return null;
  const val = parseFloat(singleMatch[1]);
  return {
    minVal: val,
    maxVal: val,
    inlineUnit: singleMatch[2]?.toLowerCase(),
  };
}

function canonicalUnit(raw?: string): string {
  if (!raw) return "";
  const u = raw.trim().toLowerCase().replace(/\s+/g, "");
  if (u === "kmph" || u === "kph" || u === "km/hr" || u === "km/h") return "km/h";
  if (u === "percent" || u === "pct" || u === "%") return "%";
  if (u === "n/mm2" || u === "n/mm²" || u === "mpa") return "mpa";
  if (u === "yr" || u === "yrs" || u === "year" || u === "years") return "years";
  if (u === "metre" || u === "metres" || u === "meter" || u === "meters" || u === "m") return "m";
  if (u === "millimetre" || u === "millimetres" || u === "mm") return "mm";
  if (u === "centimetre" || u === "centimetres" || u === "cm") return "cm";
  if (u === "kilometre" || u === "kilometres" || u === "km") return "km";
  return u;
}

const LENGTH_TO_M: Record<string, number> = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
  km: 1000,
};

function convertValueToRuleUnit(
  value: number,
  fromRaw: string | undefined,
  ruleUnitRaw: string
): number | null {
  const target = canonicalUnit(ruleUnitRaw);
  const source = canonicalUnit(fromRaw);

  // If no source unit was extracted, assume it matches the rule unit
  if (!source || source === target) return value;

  // Length conversions (mm <-> cm <-> m <-> km)
  if (source in LENGTH_TO_M && target in LENGTH_TO_M) {
    return (value * LENGTH_TO_M[source]) / LENGTH_TO_M[target];
  }

  // Ratio <-> % conversions (e.g. 0.07 ratio -> 7%)
  if (source === "ratio" && target === "%") return value * 100;
  if (source === "%" && target === "ratio") return value / 100;

  // Incompatible units (e.g. years vs m)
  return null;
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

  for (const doc of docs) {
    for (const p of doc.designParams) {
      if (matchesKeywordWordBoundary(p.parameter, "design speed")) {
        const parsed = parseValueRange(p.value);
        if (parsed && parsed.maxVal >= 40 && parsed.maxVal <= 140) {
          ctx.designSpeedKmh = parsed.maxVal;
          break;
        }
      }
    }
    if (ctx.designSpeedKmh !== undefined) break;
  }

  return ctx;
}

function matchesConditions(
  conditions: IRCRuleConditions | undefined,
  ctx: IRCCheckContext
): boolean {
  if (!conditions) return true;
  if (conditions.terrain && ctx.terrain && !conditions.terrain.includes(ctx.terrain)) {
    return false;
  }
  if (conditions.lanes && ctx.lanes && !conditions.lanes.includes(ctx.lanes)) {
    return false;
  }
  if (
    conditions.designSpeedKmh &&
    ctx.designSpeedKmh &&
    !conditions.designSpeedKmh.includes(ctx.designSpeedKmh)
  ) {
    return false;
  }
  return true;
}

export function runDeterministicIRCChecks(
  docs: ExtractedDocumentData[],
  contextOverride?: IRCCheckContext
): DraftObservation[] {
  const findings: DraftObservation[] = [];
  const ctx = { ...inferCheckContext(docs), ...contextOverride };

  for (const doc of docs) {
    // 1. Check extracted designParams against all IRC & MoRTH rules
    for (const param of doc.designParams) {
      const parsed = parseValueRange(param.value);
      if (!parsed) continue;

      const sourceUnit = param.unit?.trim() || parsed.inlineUnit;

      for (const rule of IRC_RULES) {
        if (!matchesConditions(rule.conditions, ctx)) continue;
        if (!rule.keywords.some((kw) => matchesKeywordWordBoundary(param.parameter, kw))) {
          continue;
        }

        const normMin = convertValueToRuleUnit(parsed.minVal, sourceUnit, rule.unit);
        const normMax = convertValueToRuleUnit(parsed.maxVal, sourceUnit, rule.unit);
        if (normMin === null || normMax === null) continue;

        const violatedMin = rule.min !== undefined && normMin < rule.min;
        const violatedMax = rule.max !== undefined && normMax > rule.max;

        if (violatedMin || violatedMax) {
          findings.push({
            checkType: "technical",
            severity: rule.severity,
            title: `${rule.parameter} ${violatedMin ? "below" : "exceeding"} ${rule.standard} threshold`,
            description: `Extracted "${param.parameter}" value (${param.value} ${
              param.unit ?? ""
            }) in ${doc.fileName} does not satisfy ${rule.clause} requirement (${
              rule.requirement
            }).`,
            sourceDoc: doc.fileName,
            sourcePage: `Page ${param.pageNumber}`,
            extractedValue: `${param.value} ${param.unit ?? ""}`.trim(),
            requiredValue: rule.requirement,
            codeReference: rule.clause,
            suggestedAction: `Verify design calculations at ${
              param.chainageRange || "affected stretch"
            } and revise parameter to meet ${rule.clause}.`,
          });
        }
      }
    }

    // 2. Deterministic structure width checks (IRC:SP:84-2019 & IRC:5-2015)
    for (const st of doc.structures) {
      if (!st.width) continue;
      const parsedWidth = parseValueRange(st.width);
      if (!parsedWidth) continue;
      const widthM = convertValueToRuleUnit(
        parsedWidth.minVal,
        parsedWidth.inlineUnit,
        "m"
      );
      if (widthM === null) continue;

      if (
        (matchesKeywordWordBoundary(st.type, "bridge") ||
          matchesKeywordWordBoundary(st.type, "rob")) &&
        widthM < 7.5
      ) {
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
        });
      }
    }
  }

  return findings;
}
