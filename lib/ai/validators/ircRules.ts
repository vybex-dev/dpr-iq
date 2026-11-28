import type { ExtractedDocumentData, Observation } from "@/lib/types";

export type IRCStandard =
  | "IRC:73-1980"
  | "IRC:38-1988"
  | "IRC:SP:84-2019"
  | "IRC:5-2015"
  | "IRC:37-2018"
  | "MoRTH Spec 2013";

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
}

export const IRC_RULES: IRCRule[] = [
  // ─── IRC:73-1980 — Geometric Design Standards for Rural Highways (10 rules) ───
  {
    standard: "IRC:73-1980",
    clause: "IRC:73-1980 Table 2",
    parameter: "Design Speed (Plain/Rolling Terrain - NH)",
    min: 80,
    max: 120,
    unit: "km/h",
    severity: "critical",
    requirement: "100 km/h ruling (80 km/h minimum)",
    keywords: ["design speed", "ruling speed"],
  },
  {
    standard: "IRC:73-1980",
    clause: "IRC:73-1980 Table 5",
    parameter: "Minimum Horizontal Curve Radius (100 km/h)",
    min: 360,
    unit: "m",
    severity: "critical",
    requirement: "400 m ruling, 360 m absolute minimum for 100 km/h",
    keywords: ["curve radius", "horizontal curve radius", "minimum radius"],
  },
  {
    standard: "IRC:73-1980",
    clause: "IRC:73-1980 Table 6",
    parameter: "Stopping Sight Distance (SSD - 100 km/h)",
    min: 180,
    unit: "m",
    severity: "critical",
    requirement: "Minimum 180 m at 100 km/h",
    keywords: ["stopping sight distance", "ssd"],
  },
  {
    standard: "IRC:73-1980",
    clause: "IRC:73-1980 Table 6",
    parameter: "Intermediate Sight Distance (ISD - 100 km/h)",
    min: 360,
    unit: "m",
    severity: "major",
    requirement: "Minimum 360 m (2 × SSD) at 100 km/h",
    keywords: ["intermediate sight distance", "isd"],
  },
  {
    standard: "IRC:73-1980",
    clause: "IRC:73-1980 Table 7",
    parameter: "Overtaking Sight Distance (OSD - 100 km/h)",
    min: 640,
    unit: "m",
    severity: "minor",
    requirement: "Minimum 640 m for 100 km/h",
    keywords: ["overtaking sight distance", "osd"],
  },
  {
    standard: "IRC:73-1980",
    clause: "IRC:73-1980 Sec 9.2",
    parameter: "Ruling Longitudinal Gradient (Plain/Rolling)",
    max: 3.3,
    unit: "%",
    severity: "major",
    requirement: "Maximum 3.3% (1 in 30) ruling gradient",
    keywords: ["ruling gradient", "longitudinal gradient", "gradient"],
  },
  {
    standard: "IRC:73-1980",
    clause: "IRC:73-1980 Sec 9.2",
    parameter: "Limiting Gradient (Plain/Rolling)",
    max: 5.0,
    unit: "%",
    severity: "critical",
    requirement: "Absolute maximum 5.0% (1 in 20) limiting gradient",
    keywords: ["limiting gradient", "steepest gradient", "max gradient"],
  },
  {
    standard: "IRC:73-1980",
    clause: "IRC:73-1980 Sec 8.1",
    parameter: "Pavement Camber / Crossfall",
    min: 2.0,
    max: 2.5,
    unit: "%",
    severity: "minor",
    requirement: "2.0% to 2.5% for bituminous/concrete surfacing",
    keywords: ["camber", "crossfall", "cross slope"],
  },
  {
    standard: "IRC:73-1980",
    clause: "IRC:73-1980 Sec 7.1",
    parameter: "Right of Way (ROW / PROW) Width",
    min: 45,
    max: 100,
    unit: "m",
    severity: "major",
    requirement: "Minimum 45 m (60 m desirable for 4/6-lane NH)",
    keywords: ["right of way", "row", "prow"],
  },
  {
    standard: "IRC:73-1980",
    clause: "IRC:73-1980 Sec 9.3",
    parameter: "Summit Vertical Curve K-Value (100 km/h)",
    min: 73.6,
    unit: "m/%",
    severity: "major",
    requirement: "Minimum K = 73.6 for SSD at 100 km/h",
    keywords: ["summit curve k", "k-value", "vertical curve k"],
  },

  // ─── IRC:38-1988 — Design Tables for Horizontal Curves (6 rules) ─────────────
  {
    standard: "IRC:38-1988",
    clause: "IRC:38-1988 Table 1",
    parameter: "Maximum Superelevation (Plain/Rolling)",
    min: 0,
    max: 7.0,
    unit: "%",
    severity: "critical",
    requirement: "Maximum 7.0% (0.07) in plain/rolling terrain",
    keywords: ["superelevation", "super elevation", "super-elevation"],
  },
  {
    standard: "IRC:38-1988",
    clause: "IRC:38-1988 Sec 4.2",
    parameter: "Design Coefficient of Lateral Friction",
    min: 0.1,
    max: 0.15,
    unit: "ratio",
    severity: "major",
    requirement: "Maximum 0.15 lateral friction factor",
    keywords: ["lateral friction", "side friction"],
  },
  {
    standard: "IRC:38-1988",
    clause: "IRC:38-1988 Sec 6.2",
    parameter: "Minimum Transition Curve Length (100 km/h)",
    min: 55,
    unit: "m",
    severity: "major",
    requirement: "Minimum 55 m spiral transition length",
    keywords: ["transition curve", "spiral length", "transition length"],
  },
  {
    standard: "IRC:38-1988",
    clause: "IRC:38-1988 Sec 6.5",
    parameter: "Rate of Change of Centrifugal Acceleration",
    min: 0.5,
    max: 0.8,
    unit: "m/s^3",
    severity: "advisory",
    requirement: "0.5 to 0.8 m/s³",
    keywords: ["centrifugal acceleration", "rate of change"],
  },
  {
    standard: "IRC:38-1988",
    clause: "IRC:38-1988 Sec 7.1",
    parameter: "Extra Widening on Horizontal Curves",
    min: 0,
    max: 1.5,
    unit: "m",
    severity: "minor",
    requirement: "0.6 m to 1.5 m depending on curve radius",
    keywords: ["extra widening", "curve widening"],
  },
  {
    standard: "IRC:38-1988",
    clause: "IRC:38-1988 Sec 8.2",
    parameter: "Minimum Curve Length (including transitions)",
    min: 150,
    unit: "m",
    severity: "minor",
    requirement: "Minimum 150 m for small deflection angles",
    keywords: ["minimum curve length", "curve length"],
  },

  // ─── IRC:SP:84-2019 — 4-Laning Manual for Construction & Supervision (10 rules) ───
  {
    standard: "IRC:SP:84-2019",
    clause: "IRC:SP:84-2019 Sec 2.2",
    parameter: "Main Carriageway Width (per 2-lane)",
    min: 7.0,
    max: 10.5,
    unit: "m",
    severity: "critical",
    requirement: "Minimum 7.0 m per 2-lane carriageway (7.5 m with kerb shyness)",
    keywords: ["carriageway width", "main carriageway"],
  },
  {
    standard: "IRC:SP:84-2019",
    clause: "IRC:SP:84-2019 Sec 2.6",
    parameter: "Paved Shoulder Width",
    min: 1.5,
    max: 3.0,
    unit: "m",
    severity: "major",
    requirement: "Minimum 1.5 m paved shoulder on outer side",
    keywords: ["paved shoulder"],
  },
  {
    standard: "IRC:SP:84-2019",
    clause: "IRC:SP:84-2019 Sec 2.7",
    parameter: "Earthen Shoulder Width",
    min: 1.0,
    max: 2.5,
    unit: "m",
    severity: "minor",
    requirement: "Minimum 1.0 m (2.0 m typical) earthen shoulder",
    keywords: ["earthen shoulder", "granular shoulder"],
  },
  {
    standard: "IRC:SP:84-2019",
    clause: "IRC:SP:84-2019 Sec 2.4",
    parameter: "Median Width (Rural Open Stretch)",
    min: 4.5,
    max: 9.0,
    unit: "m",
    severity: "major",
    requirement: "Minimum 4.5 m depressed/flush median (1.2 m raised in built-up)",
    keywords: ["median width", "central median"],
  },
  {
    standard: "IRC:SP:84-2019",
    clause: "IRC:SP:84-2019 Sec 2.12",
    parameter: "Service Road Carriageway Width",
    min: 7.0,
    max: 10.0,
    unit: "m",
    severity: "major",
    requirement: "Minimum 7.0 m for 2-lane service road",
    keywords: ["service road width", "service road"],
  },
  {
    standard: "IRC:SP:84-2019",
    clause: "IRC:SP:84-2019 Sec 2.10.2",
    parameter: "VUP / Overpass Vertical Clearance",
    min: 5.5,
    unit: "m",
    severity: "critical",
    requirement: "Minimum 5.5 m vertical clearance for VUP / Flyover / ROB",
    keywords: ["vup clearance", "vertical clearance", "overpass clearance"],
  },
  {
    standard: "IRC:SP:84-2019",
    clause: "IRC:SP:84-2019 Sec 2.10.3",
    parameter: "LVUP Vertical Clearance",
    min: 4.0,
    unit: "m",
    severity: "critical",
    requirement: "Minimum 4.0 m vertical clearance for Light Vehicular Underpass",
    keywords: ["lvup clearance", "lvup"],
  },
  {
    standard: "IRC:SP:84-2019",
    clause: "IRC:SP:84-2019 Sec 2.10.4",
    parameter: "PUP / Cattle Underpass Clearance",
    min: 3.0,
    unit: "m",
    severity: "major",
    requirement: "Minimum 3.0 m vertical clearance for PUP / CUP",
    keywords: ["pup clearance", "cattle underpass", "pedestrian underpass"],
  },
  {
    standard: "IRC:SP:84-2019",
    clause: "IRC:SP:84-2019 Sec 5.4",
    parameter: "Flexible Pavement Design Period",
    min: 15,
    max: 30,
    unit: "years",
    severity: "major",
    requirement: "Minimum 15 years (20 years for BOT/HAM NH)",
    keywords: ["design period", "design life"],
  },
  {
    standard: "IRC:SP:84-2019",
    clause: "IRC:SP:84-2019 Sec 4.2",
    parameter: "Embankment Side Slope (Height <= 3 m)",
    min: 2.0,
    unit: "H:1V",
    severity: "minor",
    requirement: "Minimum 2H:1V side slope",
    keywords: ["embankment slope", "side slope"],
  },

  // ─── IRC:5-2015 — Standard Specifications for Road Bridges (7 rules) ─────────
  {
    standard: "IRC:5-2015",
    clause: "IRC:5-2015 Sec 101.2",
    parameter: "Major Bridge Total Length Classification",
    min: 60,
    unit: "m",
    severity: "advisory",
    requirement: "Total length > 60 m classified as Major Bridge",
    keywords: ["major bridge span", "major bridge length"],
  },
  {
    standard: "IRC:5-2015",
    clause: "IRC:5-2015 Sec 101.3",
    parameter: "Minor Bridge Total Length Classification",
    min: 6,
    max: 60,
    unit: "m",
    severity: "advisory",
    requirement: "Total length between 6 m and 60 m classified as Minor Bridge",
    keywords: ["minor bridge span", "minor bridge length"],
  },
  {
    standard: "IRC:5-2015",
    clause: "IRC:5-2015 Sec 106.2",
    parameter: "Bridge Vertical Freeboard above HFL",
    min: 1.0,
    unit: "m",
    severity: "critical",
    requirement: "Minimum 1.0 m (1.5 m for major bridges) above Design HFL",
    keywords: ["freeboard", "hfl clearance"],
  },
  {
    standard: "IRC:5-2015",
    clause: "IRC:5-2015 Sec 112.1",
    parameter: "Bridge Deck Carriageway Width (2-lane)",
    min: 7.5,
    unit: "m",
    severity: "critical",
    requirement: "Minimum 7.5 m carriageway width on 2-lane bridge deck",
    keywords: ["bridge carriageway", "deck width"],
  },
  {
    standard: "IRC:5-2015",
    clause: "IRC:5-2015 Sec 112.3",
    parameter: "Bridge Footpath Width",
    min: 1.5,
    unit: "m",
    severity: "minor",
    requirement: "Minimum 1.5 m clear width where footpath is provided",
    keywords: ["footpath width", "bridge footpath"],
  },
  {
    standard: "IRC:5-2015",
    clause: "IRC:5-2015 Sec 105.2",
    parameter: "Bridge Design Flood Return Period",
    min: 50,
    max: 100,
    unit: "years",
    severity: "major",
    requirement: "50-year return period for minor bridges, 100-year for major bridges",
    keywords: ["return period", "design flood"],
  },
  {
    standard: "IRC:5-2015",
    clause: "IRC:5-2015 Sec 112.4",
    parameter: "Bridge Road Kerb Height",
    min: 225,
    max: 300,
    unit: "mm",
    severity: "minor",
    requirement: "225 mm to 300 mm kerb height",
    keywords: ["kerb height", "bridge kerb"],
  },

  // ─── IRC:37-2018 — Flexible Pavement Design (CBR -> Thickness) (6 rules) ──────
  {
    standard: "IRC:37-2018",
    clause: "IRC:37-2018 Sec 5.2",
    parameter: "Effective Subgrade Design CBR",
    min: 8.0,
    unit: "%",
    severity: "critical",
    requirement: "Minimum 8.0% subgrade CBR for National Highways (or stabilized)",
    keywords: ["cbr", "subgrade cbr", "effective cbr"],
  },
  {
    standard: "IRC:37-2018",
    clause: "IRC:37-2018 Sec 7.2",
    parameter: "Granular Sub-Base (GSB) Thickness",
    min: 150,
    max: 350,
    unit: "mm",
    severity: "major",
    requirement: "Minimum 150 mm (200 mm typical for NH traffic > 20 MSA)",
    keywords: ["gsb thickness", "granular sub-base", "gsb"],
  },
  {
    standard: "IRC:37-2018",
    clause: "IRC:37-2018 Sec 7.3",
    parameter: "Wet Mix Macadam (WMM) Base Thickness",
    min: 225,
    max: 300,
    unit: "mm",
    severity: "major",
    requirement: "Minimum 225 mm (250 mm standard) WMM base layer",
    keywords: ["wmm thickness", "wet mix macadam", "wmm"],
  },
  {
    standard: "IRC:37-2018",
    clause: "IRC:37-2018 Sec 7.4",
    parameter: "Dense Bituminous Macadam (DBM) Thickness",
    min: 50,
    max: 180,
    unit: "mm",
    severity: "major",
    requirement: "Minimum 50 mm (80–140 mm typical for 30–100 MSA)",
    keywords: ["dbm thickness", "dense bituminous macadam", "dbm"],
  },
  {
    standard: "IRC:37-2018",
    clause: "IRC:37-2018 Sec 7.5",
    parameter: "Bituminous Concrete (BC) Wearing Course",
    min: 30,
    max: 50,
    unit: "mm",
    severity: "major",
    requirement: "30 mm to 50 mm BC wearing course",
    keywords: ["bc thickness", "bituminous concrete", "wearing course"],
  },
  {
    standard: "IRC:37-2018",
    clause: "IRC:37-2018 Sec 4.4",
    parameter: "Design Traffic Loading (NH 4-Lane)",
    min: 20,
    unit: "MSA",
    severity: "major",
    requirement: "Minimum 20 MSA (typically 30–100 MSA for NH corridors)",
    keywords: ["design traffic", "msa", "cumulative traffic"],
  },

  // ─── MoRTH Spec 2013 — Material Quality Standards (6 rules) ──────────────────
  {
    standard: "MoRTH Spec 2013",
    clause: "MoRTH Sec 305.2.2",
    parameter: "Subgrade Compaction (% of MDD)",
    min: 97,
    max: 100,
    unit: "%",
    severity: "critical",
    requirement: "Minimum 97% of Maximum Dry Density (MDD) for top 500 mm subgrade",
    keywords: ["subgrade compaction", "mdd", "dry density"],
  },
  {
    standard: "MoRTH Spec 2013",
    clause: "MoRTH Sec 305.2.2",
    parameter: "Embankment Compaction (% of MDD)",
    min: 95,
    max: 100,
    unit: "%",
    severity: "major",
    requirement: "Minimum 95% of MDD for embankment body",
    keywords: ["embankment compaction"],
  },
  {
    standard: "MoRTH Spec 2013",
    clause: "MoRTH Table 500-14",
    parameter: "Aggregate Impact Value (BC / DBM)",
    max: 24,
    unit: "%",
    severity: "major",
    requirement: "Maximum 24% for BC (27% for DBM)",
    keywords: ["aggregate impact value", "aiv"],
  },
  {
    standard: "MoRTH Spec 2013",
    clause: "MoRTH Table 500-14",
    parameter: "Los Angeles Abrasion Value (BC)",
    max: 30,
    unit: "%",
    severity: "major",
    requirement: "Maximum 30% for Bituminous Concrete",
    keywords: ["los angeles abrasion", "la abrasion", "abrasion value"],
  },
  {
    standard: "MoRTH Spec 2013",
    clause: "MoRTH Table 400-12",
    parameter: "Combined Flakiness & Elongation Index",
    max: 35,
    unit: "%",
    severity: "minor",
    requirement: "Maximum 35% combined flakiness and elongation index",
    keywords: ["flakiness", "elongation index"],
  },
  {
    standard: "MoRTH Spec 2013",
    clause: "MoRTH Sec 1700",
    parameter: "Minimum Structural Concrete Grade (Bridges)",
    min: 30,
    unit: "MPa",
    severity: "critical",
    requirement: "Minimum M30 (30 MPa) for RCC bridge components (M35/M40 severe)",
    keywords: ["concrete grade", "characteristic strength", "m30", "m35"],
  },
];

function extractFirstNumber(raw: string): number | null {
  const m = raw.match(/(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : null;
}

export type DraftObservation = Omit<
  Observation,
  "id" | "projectId" | "createdAt" | "status"
>;

export function runDeterministicIRCChecks(
  docs: ExtractedDocumentData[]
): DraftObservation[] {
  const findings: DraftObservation[] = [];

  for (const doc of docs) {
    // 1. Check extracted designParams against all 45 IRC & MoRTH rules
    for (const param of doc.designParams) {
      const nameLower = param.parameter.toLowerCase();
      const num = extractFirstNumber(param.value);
      if (num === null) continue;

      for (const rule of IRC_RULES) {
        if (!rule.keywords.some((kw) => nameLower.includes(kw))) continue;

        const violatedMin = rule.min !== undefined && num < rule.min;
        const violatedMax = rule.max !== undefined && num > rule.max;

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
      const widthNum = extractFirstNumber(st.width);
      if (widthNum === null) continue;

      const typeLower = st.type.toLowerCase();
      if (
        (typeLower.includes("bridge") || typeLower.includes("rob")) &&
        widthNum < 7.5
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
