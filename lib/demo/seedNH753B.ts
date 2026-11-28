import {
  createProject,
  createDocumentRecord,
  updateDocumentRecord,
  saveDocumentChunks,
  saveExtractedData,
  saveValidationResults,
  type NewObservationInput,
} from "@/lib/firebase/firestore";
import type { DocumentCategory, Project } from "@/lib/types";

const DEMO_DOCS: Array<{
  fileName: string;
  category: DocumentCategory;
  pageCount: number;
  fileSizeBytes: number;
  summary: string;
  chunkText: string;
  chainages: Array<{
    startKm: string;
    endKm?: string;
    lengthKm?: number;
    description: string;
    pageNumber: number;
  }>;
  structures: Array<{
    type: string;
    chainage: string;
    spanArrangement?: string;
    width?: string;
    proposedWork?: string;
    pageNumber: number;
  }>;
  designParams: Array<{
    parameter: string;
    value: string;
    unit?: string;
    ircReference?: string;
    chainageRange?: string;
    pageNumber: number;
  }>;
}> = [
  {
    fileName: "Schedule A (NH-753B).pdf",
    category: "schedule_a",
    pageCount: 19,
    fileSizeBytes: 1_240_000,
    summary:
      "Defines the existing site of NH-753B (GJ/MH Border–Sagbara–Dediapada–Netrang, Ch. 116+670 to 172+900, 56.23 km) including existing 2-lane carriageway, ROW availability, and existing bridges/culverts.",
    chunkText:
      "SCHEDULE - A (See Clause 10.1) SITE OF THE PROJECT. Upgradation of Existing 2-Lane to 4-Lane of GJ/MH Border-Sagbara-Dediapada-Netrang Section (Design Ch. 116+670 to Design Ch. 172+900) of NH-753B on Hybrid Annuity Mode in the State of Gujarat. Existing Right of Way varies from 24m to 30m in built-up sections.",
    chainages: [
      {
        startKm: "Km 116+670",
        endKm: "Km 172+900",
        lengthKm: 56.23,
        description: "GJ/MH Border–Sagbara–Dediapada–Netrang Corridor",
        pageNumber: 1,
      },
    ],
    structures: [
      {
        type: "Major Bridge",
        chainage: "Km 128+450",
        spanArrangement: "4 x 25.0 m",
        width: "7.5 m (existing)",
        proposedWork: "Widening / New 2-lane parallel structure",
        pageNumber: 7,
      },
      {
        type: "Minor Bridge",
        chainage: "Km 142+110",
        spanArrangement: "2 x 15.0 m",
        width: "7.5 m",
        proposedWork: "Reconstruction to 4-lane standard",
        pageNumber: 9,
      },
    ],
    designParams: [
      {
        parameter: "Existing Right of Way (ROW)",
        value: "30",
        unit: "m",
        ircReference: "IRC:73-1980 Sec 7",
        chainageRange: "Km 116+670 to Km 172+900",
        pageNumber: 3,
      },
    ],
  },
  {
    fileName: "Schedule B (NH-753B).pdf",
    category: "schedule_b",
    pageCount: 61,
    fileSizeBytes: 3_480_000,
    summary:
      "Details the scope of development for 4-laning NH-753B (56.23 km) including geometric standards, bypasses, VUPs, major/minor bridges, culverts, and service roads.",
    chunkText:
      "SCHEDULE - B (See Clause 2.1) DEVELOPMENT OF THE PROJECT. Four-laning with paved shoulders. Design Speed: 100 km/h ruling (70 km/h in sharp hilly/built-up curves). Main carriageway width: 2 x 7.0 m with 1.5 m paved shoulder.",
    chainages: [
      {
        startKm: "Km 116+670",
        endKm: "Km 172+900",
        lengthKm: 56.23,
        description: "4-Lane Divided Carriageway with Paved Shoulders",
        pageNumber: 2,
      },
    ],
    structures: [
      {
        type: "Major Bridge",
        chainage: "Km 128+450",
        spanArrangement: "4 x 25.0 m",
        width: "2 x 12.0 m",
        proposedWork: "New 4-lane Major Bridge",
        pageNumber: 18,
      },
      {
        type: "Vehicular Underpass (VUP)",
        chainage: "Km 136+200",
        spanArrangement: "1 x 20.0 m",
        width: "2 x 12.0 m",
        proposedWork: "New VUP at Sagbara Junction",
        pageNumber: 24,
      },
      {
        type: "Box Culvert",
        chainage: "Km 151+800",
        spanArrangement: "2 x 4.0 m",
        width: "24.0 m",
        proposedWork: "Reconstruction",
        pageNumber: 31,
      },
    ],
    designParams: [
      {
        parameter: "Design Speed (Built-up / Sharp Curve)",
        value: "70",
        unit: "km/h",
        ircReference: "IRC:73-1980 / IRC:SP:84",
        chainageRange: "Km 134+000 to Km 137+500",
        pageNumber: 6,
      },
      {
        parameter: "Carriageway Width (per 2-lane carriageway)",
        value: "7.0",
        unit: "m",
        ircReference: "IRC:SP:84-2019 Sec 2.2",
        chainageRange: "Km 116+670 to Km 172+900",
        pageNumber: 7,
      },
      {
        parameter: "Paved Shoulder Width",
        value: "1.5",
        unit: "m",
        ircReference: "IRC:SP:84-2019 Sec 2.6",
        chainageRange: "Km 116+670 to Km 172+900",
        pageNumber: 7,
      },
    ],
  },
  {
    fileName: "Schedule C (NH-753B).pdf",
    category: "schedule_c",
    pageCount: 24,
    fileSizeBytes: 1_520_000,
    summary:
      "Specifies project facilities including Toll Plaza, Way-side Amenities, Truck Lay-byes, Bus Bays, Highway Lighting, and Traffic Aid Posts.",
    chunkText:
      "SCHEDULE - C (Project Facilities). Toll Plaza at Ch. 145+300, Bus Bays at 14 locations, Highway Lighting across all VUPs, major bridges, and built-up stretches.",
    chainages: [
      {
        startKm: "Km 145+300",
        description: "Proposed Toll Plaza Location",
        pageNumber: 4,
      },
    ],
    structures: [],
    designParams: [],
  },
  {
    fileName: "Schedule D (NH-753B).pdf",
    category: "schedule_d",
    pageCount: 12,
    fileSizeBytes: 890_000,
    summary:
      "Mandates compliance with IRC:SP:84-2019 (Manual of Specifications and Standards for Four Laning of Highways) and MoRTH Specifications.",
    chunkText:
      "SCHEDULE - D SPECIFICATIONS AND STANDARDS. The Concessionaire shall comply with IRC:SP:84-2019, IRC:73-1980, IRC:38-1988, and IRC:37-2018.",
    chainages: [],
    structures: [],
    designParams: [
      {
        parameter: "Maximum Superelevation",
        value: "7.0",
        unit: "%",
        ircReference: "IRC:38-1988 Table 1",
        pageNumber: 5,
      },
    ],
  },
];

const DEMO_OBSERVATIONS: NewObservationInput[] = [
  {
    checkType: "technical",
    severity: "critical",
    title: "Design Speed (70 km/h) below IRC:SP:84 minimum for 4-lane NH",
    description:
      "Schedule B specifies a reduced design speed of 70 km/h between Km 134+000 and Km 137+500, which is below the 80 km/h minimum / 100 km/h ruling speed required by IRC:73-1980 and IRC:SP:84-2019 for plain/rolling terrain.",
    sourceDoc: "Schedule B (NH-753B).pdf",
    sourcePage: "Page 6",
    extractedValue: "70 km/h",
    requiredValue: "100 km/h ruling (80 km/h minimum)",
    codeReference: "IRC:73-1980 (Table 2) / IRC:SP:84",
    suggestedAction:
      "Submit formal geometric exception justification or realign curve radii to achieve at least 80 km/h design speed.",
  },
  {
    checkType: "technical",
    severity: "major",
    title: "Existing ROW (30 m) below 45–60 m 4-lane NH requirement",
    description:
      "Schedule A records existing Right of Way at 30 m in built-up stretches, whereas 4-laning under IRC:SP:84 requires 45–60 m PROW. Land acquisition status must be reconciled.",
    sourceDoc: "Schedule A (NH-753B).pdf",
    sourcePage: "Page 3",
    extractedValue: "30 m",
    requiredValue: "Minimum 45 m (60 m desirable)",
    codeReference: "IRC:73-1980 (Sec 7) / IRC:SP:84",
    suggestedAction:
      "Verify 3D/3G land acquisition awards for the deficit 15–30 m corridor prior to appointed date.",
  },
  {
    checkType: "completeness",
    severity: "major",
    title: "Missing required DPR package: Bill of Quantities (BOQ)",
    description:
      "No BOQ / Cost Estimate document has been uploaded to the NH-753B workspace yet. Arithmetic and rate cross-checks require the BOQ PDF.",
    sourceDoc: "Project Completeness Matrix",
    extractedValue: "Missing",
    requiredValue: "BOQ uploaded & parsed",
    codeReference: "NHAI DPR Submission Checklist",
    suggestedAction:
      "Upload the NH-753B BOQ / Cost Estimate PDF and re-run validation.",
  },
  {
    checkType: "schedule",
    severity: "minor",
    title: "Toll Plaza (Km 145+300) lighting & approach details cross-check",
    description:
      "Schedule C specifies the Toll Plaza at Km 145+300; ensure transition flare lengths and high-mast lighting quantities are explicitly cross-referenced in Schedule B.",
    sourceDoc: "Schedule C (NH-753B).pdf vs Schedule B (NH-753B).pdf",
    sourcePage: "Page 4",
    codeReference: "NHAI EPC Schedule B ↔ Schedule C",
    suggestedAction:
      "Add explicit cross-reference clause in Schedule B Appendix B-I for Toll Plaza civil & electrical works.",
  },
];

export async function seedNH753BDemoProject(ownerId: string): Promise<Project> {
  const project = await createProject(ownerId, {
    name: "Upgradation of NH-753B (GJ/MH Border–Sagbara–Netrang)",
    highwayCode: "NH-753B",
    description:
      "4-Laning of Design Ch. 116+670 to 172+900 (56.23 km) on Hybrid Annuity Mode in Gujarat.",
  });

  for (const item of DEMO_DOCS) {
    const docRecord = await createDocumentRecord({
      projectId: project.id,
      ownerId,
      fileName: item.fileName,
      fileType: "application/pdf",
      fileURL: "",
      fileSizeBytes: item.fileSizeBytes,
      category: item.category,
      status: "ready",
    });

    await saveDocumentChunks(project.id, docRecord.id, ownerId, [
      {
        chunkIndex: 0,
        pageNumber: 1,
        text: item.chunkText,
        charCount: item.chunkText.length,
      },
    ]);

    await updateDocumentRecord(docRecord.id, {
      pageCount: item.pageCount,
      chunkCount: 1,
    });

    await saveExtractedData(docRecord.id, project.id, ownerId, {
      fileName: item.fileName,
      category: item.category,
      summary: item.summary,
      tables: [],
      chainages: item.chainages,
      structures: item.structures,
      quantities: [],
      designParams: item.designParams,
      missingSections: [],
      provider: "gemini",
    });
  }

  const consistencyScore = 78;
  await saveValidationResults(
    project.id,
    ownerId,
    DEMO_OBSERVATIONS,
    consistencyScore
  );

  return {
    ...project,
    status: "done",
    documentCount: DEMO_DOCS.length,
    observationCount: DEMO_OBSERVATIONS.length,
    consistencyScore,
  };
}
