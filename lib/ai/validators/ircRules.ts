import type { ExtractedDocumentData, Observation } from "@/lib/types";

export interface IRCRule {
  code: string;
  parameter: string;
  requirement: string;
  minNumeric?: number;
  maxNumeric?: number;
  unit: string;
  severity: Observation["severity"];
  keywords: string[];
}

export const IRC_RULES: IRCRule[] = [
  {
    code: "IRC:73-1980 (Table 2) / IRC:SP:84",
    parameter: "Design Speed (Plain/Rolling Terrain - NH)",
    requirement: "100 km/h ruling (80 km/h minimum)",
    minNumeric: 80,
    unit: "km/h",
    severity: "critical",
    keywords: ["design speed", "ruling speed"],
  },
  {
    code: "IRC:SP:84-2019 (Sec 2.2)",
    parameter: "Carriageway Width (per 2-lane carriageway)",
    requirement: "Minimum 7.0 m (7.5 m with kerb shyness)",
    minNumeric: 7.0,
    unit: "m",
    severity: "critical",
    keywords: ["carriageway width", "main carriageway"],
  },
  {
    code: "IRC:SP:84-2019 (Sec 2.6)",
    parameter: "Paved Shoulder Width",
    requirement: "Minimum 1.5 m on each side",
    minNumeric: 1.5,
    unit: "m",
    severity: "major",
    keywords: ["paved shoulder"],
  },
  {
    code: "IRC:73-1980 (Sec 7) / IRC:SP:84",
    parameter: "Right of Way (ROW) Width",
    requirement: "Minimum 45 m (60 m desirable for 4/6-lane NH)",
    minNumeric: 45,
    unit: "m",
    severity: "major",
    keywords: ["right of way", "row", "prow"],
  },
  {
    code: "IRC:38-1988 (Table 1)",
    parameter: "Maximum Superelevation (Plain/Rolling)",
    requirement: "Maximum 7.0% (0.07)",
    maxNumeric: 7.0,
    unit: "%",
    severity: "critical",
    keywords: ["superelevation", "super elevation", "super-elevation"],
  },
  {
    code: "IRC:73-1980 (Sec 9.2)",
    parameter: "Ruling Gradient (Plain/Rolling)",
    requirement: "Maximum 3.3% (1 in 30) ruling, 5.0% limiting",
    maxNumeric: 5.0,
    unit: "%",
    severity: "major",
    keywords: ["gradient", "longitudinal gradient", "ruling gradient"],
  },
  {
    code: "IRC:73-1980 (Sec 8.1)",
    parameter: "Camber / Crossfall (Bituminous/Concrete)",
    requirement: "2.0% to 2.5%",
    minNumeric: 1.5,
    maxNumeric: 3.0,
    unit: "%",
    severity: "minor",
    keywords: ["camber", "crossfall", "cross slope"],
  },
];

function extractFirstNumber(raw: string): number | null {
  const m = raw.match(/(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : null;
}

export type DraftObservation = Omit<Observation, "id" | "projectId" | "createdAt" | "status">;

export function runDeterministicIRCChecks(
  docs: ExtractedDocumentData[]
): DraftObservation[] {
  const findings: DraftObservation[] = [];

  for (const doc of docs) {
    for (const param of doc.designParams) {
      const nameLower = param.parameter.toLowerCase();
      const num = extractFirstNumber(param.value);
      if (num === null) continue;

      for (const rule of IRC_RULES) {
        if (!rule.keywords.some((kw) => nameLower.includes(kw))) continue;

        const violatedMin =
          rule.minNumeric !== undefined && num < rule.minNumeric;
        const violatedMax =
          rule.maxNumeric !== undefined && num > rule.maxNumeric;

        if (violatedMin || violatedMax) {
          findings.push({
            checkType: "technical",
            severity: rule.severity,
            title: `${rule.parameter} below/exceeding IRC threshold`,
            description: `Extracted "${param.parameter}" value (${param.value} ${
              param.unit ?? ""
            }) in ${doc.fileName} does not satisfy ${rule.code} requirement (${
              rule.requirement
            }).`,
            sourceDoc: doc.fileName,
            sourcePage: `Page ${param.pageNumber}`,
            extractedValue: `${param.value} ${param.unit ?? ""}`.trim(),
            requiredValue: rule.requirement,
            codeReference: rule.code,
            suggestedAction: `Verify geometric design calculations at ${
              param.chainageRange || "affected stretch"
            } and revise parameter to meet ${rule.code}.`,
          });
        }
      }
    }
  }

  return findings;
}
