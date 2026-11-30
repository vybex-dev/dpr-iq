import { runDeterministicIRCChecks } from "../lib/ai/validators/ircRules";
import { runDeterministicScheduleChecks } from "../lib/ai/validators/scheduleValidator";
import { runDeterministicBOQChecks } from "../lib/ai/validators/quantityValidator";
import {
  classifySeverity,
  computeConsistencyScore,
  deduplicateObservations,
  verifyObservationQuote,
} from "../lib/ai/validators";
import type { ExtractedDocumentData } from "../lib/types";
import type { DraftObservation } from "../lib/ai/validators/ircRules";

interface SeededDefect {
  id: string;
  category: "technical" | "schedule" | "quantity";
  description: string;
  match: (obs: DraftObservation) => boolean;
}

function buildCleanBaseline(): {
  docs: ExtractedDocumentData[];
  pageTextsByDoc: Record<string, Record<number, string>>;
} {
  const now = new Date();
  const docs: ExtractedDocumentData[] = [
    {
      id: "doc_sched_a",
      documentId: "doc_sched_a",
      projectId: "eval_nh753b",
      ownerId: "eval",
      fileName: "Schedule A (NH-753B).pdf",
      category: "schedule_a",
      summary:
        "4-Laning of NH-753B in plain and rolling terrain (Km 116+670 to Km 172+900, 56.23 km).",
      tables: [
        {
          title: "Major Bridges",
          pageNumber: 7,
          headers: ["Chainage", "Span", "Width"],
          rows: [["Km 128+450", "4 x 25.0 m", "12.0 m"]],
        },
      ],
      chainages: [
        {
          startKm: "Km 116+670",
          endKm: "Km 172+900",
          lengthKm: 56.23,
          description: "Main corridor",
          pageNumber: 1,
        },
      ],
      structures: [
        {
          type: "Major Bridge",
          chainage: "Km 128+450",
          spanArrangement: "4 x 25.0 m",
          width: "12.0 m",
          pageNumber: 7,
        },
        {
          type: "Minor Bridge",
          chainage: "Km 142+110",
          spanArrangement: "2 x 15.0 m",
          width: "12.0 m",
          pageNumber: 9,
        },
      ],
      quantities: [],
      designParams: [
        {
          parameter: "Design Speed",
          value: "100",
          unit: "km/h",
          ircReference: "IRC:73-1980 Table 2",
          pageNumber: 2,
        },
      ],
      missingSections: [],
      provider: "gemini",
      extractedAt: now,
    },
    {
      id: "doc_sched_b",
      documentId: "doc_sched_b",
      projectId: "eval_nh753b",
      ownerId: "eval",
      fileName: "Schedule B (NH-753B).pdf",
      category: "schedule_b",
      summary:
        "Scope of 4-laning work on NH-753B (Km 116+670 to Km 172+900, 56.23 km) in plain/rolling terrain.",
      tables: [
        {
          title: "Geometric Standards",
          pageNumber: 4,
          headers: ["Parameter", "Value"],
          rows: [["Design Speed", "100 km/h"]],
        },
      ],
      chainages: [
        {
          startKm: "Km 116+670",
          endKm: "Km 172+900",
          lengthKm: 56.23,
          description: "Main 4-lane scope",
          pageNumber: 1,
        },
      ],
      structures: [
        {
          type: "Major Bridge",
          chainage: "Km 128+450",
          spanArrangement: "4 x 25.0 m",
          width: "12.0 m",
          pageNumber: 5,
        },
        {
          type: "Minor Bridge",
          chainage: "Km 142+110",
          spanArrangement: "2 x 15.0 m",
          width: "12.0 m",
          pageNumber: 6,
        },
      ],
      quantities: [],
      designParams: [
        {
          parameter: "Design Speed",
          value: "100",
          unit: "km/h",
          pageNumber: 4,
        },
        {
          parameter: "Main Carriageway Width",
          value: "7.5",
          unit: "m",
          pageNumber: 4,
        },
      ],
      missingSections: [],
      provider: "gemini",
      extractedAt: now,
    },
    {
      id: "doc_boq",
      documentId: "doc_boq",
      projectId: "eval_nh753b",
      ownerId: "eval",
      fileName: "BOQ_NH753B.xlsx",
      category: "boq",
      summary: "Bill of Quantities for NH-753B 4-laning.",
      tables: [],
      chainages: [
        {
          startKm: "Km 116+670",
          endKm: "Km 172+900",
          lengthKm: 56.23,
          description: "BOQ corridor",
          pageNumber: 1,
        },
      ],
      structures: [],
      quantities: [
        {
          itemCode: "3.01",
          description: "Granular Sub-Base (GSB) Grading I",
          unit: "cum",
          quantity: "1,20,000",
          rate: "1,450",
          amount: "17,40,00,000",
          pageNumber: 1,
        },
        {
          itemCode: "3.02",
          description: "Wet Mix Macadam (WMM) Base Course",
          unit: "cum",
          quantity: "1,00,000",
          rate: "1,850",
          amount: "18,50,00,000",
          pageNumber: 1,
        },
        {
          itemCode: "",
          description: "Sub-total Pavement Works",
          amount: "35,90,00,000",
          pageNumber: 1,
        },
      ],
      designParams: [],
      missingSections: [],
      provider: "gemini",
      extractedAt: now,
    },
  ];

  const pageTextsByDoc: Record<string, Record<number, string>> = {
    "Schedule A (NH-753B).pdf": {
      1: "Schedule A Km 116+670 to Km 172+900 length 56.23 km",
      2: "Design Speed 100 km/h",
      7: "Major Bridge at Km 128+450 4 x 25.0 m width 12.0 m",
      9: "Minor Bridge at Km 142+110 2 x 15.0 m width 12.0 m",
    },
    "Schedule B (NH-753B).pdf": {
      1: "Schedule B Km 116+670 to Km 172+900 length 56.23 km",
      4: "Design Speed 100 km/h Main Carriageway Width 7.5 m",
      5: "Major Bridge at Km 128+450 4 x 25.0 m width 12.0 m",
      6: "Minor Bridge at Km 142+110 2 x 15.0 m width 12.0 m",
    },
    "BOQ_NH753B.xlsx": {
      1: "3.01 Granular Sub-Base 1,20,000 1,450 17,40,00,000 3.02 Wet Mix Macadam 1,00,000 1,850 18,50,00,000 Sub-total Pavement Works 35,90,00,000",
    },
  };

  return { docs, pageTextsByDoc };
}

function buildSeededDataset(): {
  docs: ExtractedDocumentData[];
  pageTextsByDoc: Record<string, Record<number, string>>;
  expectedDefects: SeededDefect[];
} {
  const { docs, pageTextsByDoc } = buildCleanBaseline();
  const schedA = docs[0];
  const schedB = docs[1];
  const boq = docs[2];

  // Defect 1 (Technical, unit-normalised): Horizontal curve radius 280000 mm (= 280 m < 360 m at 100 km/h)
  schedB.designParams.push({
    parameter: "Minimum Horizontal Curve Radius",
    value: "280000",
    unit: "mm",
    chainageRange: "Km 134+200",
    pageNumber: 4,
  });
  pageTextsByDoc["Schedule B (NH-753B).pdf"][4] += " Minimum Horizontal Curve Radius 280000 mm at Km 134+200";

  // Defect 2 (Technical, range parsing): Pavement Camber 1.5 - 3.2 % (outside 2.0 - 2.5 %)
  schedB.designParams.push({
    parameter: "Pavement Camber",
    value: "1.5 - 3.2",
    unit: "%",
    chainageRange: "Km 120+000 to Km 130+000",
    pageNumber: 4,
  });
  pageTextsByDoc["Schedule B (NH-753B).pdf"][4] += " Pavement Camber 1.5 - 3.2 %";

  // Defect 3 (Technical, 1-in-N gradient): Ruling Gradient 1 in 25 (= 4.0% > 3.3%)
  schedB.designParams.push({
    parameter: "Ruling Gradient",
    value: "1 in 25",
    unit: "",
    chainageRange: "Km 150+000",
    pageNumber: 4,
  });
  pageTextsByDoc["Schedule B (NH-753B).pdf"][4] += " Ruling Gradient 1 in 25";

  // Defect 4 (Technical, Bridge deck width < 7.5 m): Box Culvert / Bridge at Km 160+500 with 6.5 m width
  schedA.structures.push({
    type: "Minor Bridge",
    chainage: "Km 160+500",
    spanArrangement: "1 x 18.0 m",
    width: "6.5 m",
    pageNumber: 10,
  });
  schedB.structures.push({
    type: "Minor Bridge",
    chainage: "Km 160+500",
    spanArrangement: "1 x 18.0 m",
    width: "6.5 m",
    pageNumber: 7,
  });
  pageTextsByDoc["Schedule A (NH-753B).pdf"][10] = "Minor Bridge Km 160+500 1 x 18.0 m 6.5 m";
  pageTextsByDoc["Schedule B (NH-753B).pdf"][7] = "Minor Bridge Km 160+500 1 x 18.0 m 6.5 m";

  // Defect 5 (Schedule, span mismatch at Km 128+450): Schedule B says 3 x 25.0 m vs Schedule A 4 x 25.0 m
  schedB.structures[0].spanArrangement = "3 x 25.0 m";
  pageTextsByDoc["Schedule B (NH-753B).pdf"][5] = "Major Bridge at Km 128+450 3 x 25.0 m width 12.0 m";

  // Defect 6 (Schedule, chainage shift): Minor Bridge at Km 142+110 in A vs Km 142+260 in B (150 m shift)
  schedB.structures[1].chainage = "Km 142+260";
  pageTextsByDoc["Schedule B (NH-753B).pdf"][6] = "Minor Bridge at Km 142+260 2 x 15.0 m width 12.0 m";

  // Defect 7 (Schedule, missing structure): VUP at Km 155+000 in Schedule B missing in Schedule A
  schedB.structures.push({
    type: "VUP",
    chainage: "Km 155+000",
    spanArrangement: "1 x 20.0 m",
    width: "12.0 m",
    pageNumber: 8,
  });
  pageTextsByDoc["Schedule B (NH-753B).pdf"][8] = "VUP at Km 155+000 1 x 20.0 m 12.0 m";

  // Defect 8 (Schedule, chainage gap): Split Schedule B chainage leaving a 2 km gap (140+000 to 142+000)
  schedB.chainages = [
    {
      startKm: "Km 116+670",
      endKm: "Km 140+000",
      lengthKm: 23.33,
      description: "Pkg 1",
      pageNumber: 1,
    },
    {
      startKm: "Km 142+000",
      endKm: "Km 172+900",
      lengthKm: 30.9,
      description: "Pkg 2",
      pageNumber: 1,
    },
  ];
  pageTextsByDoc["Schedule B (NH-753B).pdf"][1] =
    "Schedule B Km 116+670 to Km 140+000 and Km 142+000 to Km 172+900";

  // Defect 9 (BOQ arithmetic): 4.01 Bituminous Concrete 50,000 * 4,200 = 21,00,00,000, but stated as 25,00,00,000
  boq.quantities.splice(2, 0, {
    itemCode: "4.01",
    description: "Bituminous Concrete (BC) Wearing Course",
    unit: "cum",
    quantity: "50,000",
    rate: "4,200",
    amount: "25,00,00,000",
    pageNumber: 2,
  });
  // Update subtotal to match the (bad) 25 Cr + 35.9 Cr = 60.9 Cr so subtotal check stays clean on this item
  boq.quantities[3] = {
    itemCode: "",
    description: "Sub-total Pavement Works",
    amount: "60,90,00,000",
    pageNumber: 2,
  };
  pageTextsByDoc["BOQ_NH753B.xlsx"][2] =
    "4.01 Bituminous Concrete 50,000 4,200 25,00,00,000 Sub-total Pavement Works 60,90,00,000";

  // Defect 10 (BOQ duplicate): Duplicate 3.01 Granular Sub-Base on page 3
  boq.quantities.push({
    itemCode: "3.01",
    description: "Granular Sub-Base (GSB) Grading I",
    unit: "cum",
    quantity: "1,20,000",
    rate: "1,450",
    amount: "17,40,00,000",
    pageNumber: 3,
  });
  pageTextsByDoc["BOQ_NH753B.xlsx"][3] =
    "3.01 Granular Sub-Base (GSB) Grading I 1,20,000 1,450 17,40,00,000";

  const expectedDefects: SeededDefect[] = [
    {
      id: "D1",
      category: "technical",
      description: "Horizontal curve radius 280000 mm (280 m < 360 m)",
      match: (o) => o.checkType === "technical" && /curve radius/i.test(o.title),
    },
    {
      id: "D2",
      category: "technical",
      description: "Pavement camber range 1.5 - 3.2% outside 2.0 - 2.5%",
      match: (o) => o.checkType === "technical" && /camber/i.test(o.title),
    },
    {
      id: "D3",
      category: "technical",
      description: "Ruling gradient 1 in 25 (4.0% > 3.3%)",
      match: (o) => o.checkType === "technical" && /ruling longitudinal gradient/i.test(o.title),
    },
    {
      id: "D4",
      category: "technical",
      description: "Bridge deck width 6.5 m < 7.5 m at Km 160+500",
      match: (o) => o.checkType === "technical" && /bridge deck width/i.test(o.title) && /160\+500/.test(o.title),
    },
    {
      id: "D5",
      category: "schedule",
      description: "Major Bridge span mismatch at Km 128+450 (4x25m vs 3x25m)",
      match: (o) => o.checkType === "schedule" && /span mismatch/i.test(o.title) && /128\+450/.test(o.title),
    },
    {
      id: "D6",
      category: "schedule",
      description: "Minor Bridge chainage shift (142+110 vs 142+260)",
      match: (o) => o.checkType === "schedule" && /chainage shift/i.test(o.title) && /142\+110/.test(o.title),
    },
    {
      id: "D7",
      category: "schedule",
      description: "VUP at Km 155+000 missing in Schedule A",
      match: (o) => o.checkType === "schedule" && /vup.*(missing|no counterpart)/i.test(o.title) && /155\+000/.test(o.title),
    },
    {
      id: "D8",
      category: "schedule",
      description: "Chainage gap between Km 140+000 and Km 142+000",
      match: (o) => o.checkType === "schedule" && /chainage gap/i.test(o.title),
    },
    {
      id: "D9",
      category: "quantity",
      description: "BOQ arithmetic mismatch on 4.01 Bituminous Concrete",
      match: (o) => o.checkType === "quantity" && /arithmetic mismatch/i.test(o.title) && /4\.01/.test(o.title),
    },
    {
      id: "D10",
      category: "quantity",
      description: "Duplicate BOQ item 3.01 Granular Sub-Base",
      match: (o) => o.checkType === "quantity" && /duplicate boq/i.test(o.title) && /3\.01/.test(o.title),
    },
  ];

  return { docs, pageTextsByDoc, expectedDefects };
}

function runChecks(
  docs: ExtractedDocumentData[],
  pageTextsByDoc: Record<string, Record<number, string>>
): DraftObservation[] {
  const raw = [
    ...runDeterministicIRCChecks(docs),
    ...runDeterministicScheduleChecks(docs),
    ...runDeterministicBOQChecks(docs),
  ];

  const verified = raw
    .map((obs) => ({
      ...obs,
      severity: classifySeverity(obs),
      evidenceQuote: obs.evidenceQuote ?? obs.extractedValue,
    }))
    .filter((obs) => verifyObservationQuote(obs, docs, pageTextsByDoc));

  return deduplicateObservations(verified);
}

// 1. Clean baseline check (expected 0 false positives)
const baseline = buildCleanBaseline();
const baselineFindings = runChecks(baseline.docs, baseline.pageTextsByDoc);
const baselineScore = computeConsistencyScore(baselineFindings, baseline.docs);

// 2. Seeded defect benchmark
const seeded = buildSeededDataset();
const seededFindings = runChecks(seeded.docs, seeded.pageTextsByDoc);
const seededScore = computeConsistencyScore(seededFindings, seeded.docs);

const matchedFindingIdx = new Set<number>();
let tp = 0;
let fn = 0;

console.log("=== DPR-IQ Phase 4 Deterministic Engine Evaluation ===");
console.log(`Clean Baseline Findings (expected 0): ${baselineFindings.length} (Score: ${baselineScore}%)`);
console.log("");

for (const defect of seeded.expectedDefects) {
  const idx = seededFindings.findIndex((f, i) => !matchedFindingIdx.has(i) && defect.match(f));
  if (idx !== -1) {
    matchedFindingIdx.add(idx);
    tp++;
    console.log(`[PASS] ${defect.id} (${defect.category}): ${defect.description}`);
  } else {
    fn++;
    console.log(`[MISS] ${defect.id} (${defect.category}): ${defect.description}`);
  }
}

// Note: D8 (2km gap in Schedule B) also causes a 2km total length mismatch (expected secondary effect)
const unmatchedFindings = seededFindings.filter((_, i) => !matchedFindingIdx.has(i));
const fp = unmatchedFindings.filter(
  (f) => !/total project length mismatch/i.test(f.title)
).length;

const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
const recall = tp + fn > 0 ? tp / (tp + fn) : 1;
const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

console.log("");
console.log(`Seeded Findings Total: ${seededFindings.length} (Consistency Score: ${seededScore}%)`);
if (unmatchedFindings.length > 0) {
  console.log("Additional / Secondary Findings:");
  for (const uf of unmatchedFindings) {
    console.log(`  - [${uf.checkType}] ${uf.title}`);
  }
}
console.log("");
console.log(`TP: ${tp} | FP: ${fp} | FN: ${fn}`);
console.log(`Precision: ${(precision * 100).toFixed(1)}%`);
console.log(`Recall:    ${(recall * 100).toFixed(1)}%`);
console.log(`F1 Score:  ${(f1 * 100).toFixed(1)}%`);
