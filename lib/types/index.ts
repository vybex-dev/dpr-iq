// ─── User ────────────────────────────────────────────────────────────────────
export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  createdAt: Date;
}

// ─── Project ─────────────────────────────────────────────────────────────────
export type ProjectStatus = "idle" | "processing" | "done" | "error";

export interface Project {
  id: string;
  name: string;
  highwayCode: string;
  description?: string;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
  status: ProjectStatus;
  consistencyScore: number; // 0-100
  documentCount: number;
  observationCount: number;
}

// ─── Document ─────────────────────────────────────────────────────────────────
export type DocumentCategory =
  | "dpr"
  | "schedule_a"
  | "schedule_b"
  | "schedule_c"
  | "schedule_d"
  | "boq"
  | "cost_estimate"
  | "drawing"
  | "other";

export type DocumentStatus =
  | "uploading"
  | "parsing"
  | "extracted"
  | "ready"
  | "error";

export interface ProjectDocument {
  id: string;
  projectId: string;
  ownerId: string;
  fileName: string;
  fileType: string;
  fileURL: string;
  storagePath?: string;
  fileSizeBytes: number;
  category: DocumentCategory;
  status: DocumentStatus;
  pageCount?: number;
  chunkCount?: number;
  errorMessage?: string;
  extractedAt?: Date;
  uploadedAt: Date;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  projectId: string;
  ownerId: string;
  chunkIndex: number;
  pageNumber: number;
  text: string;
  charCount: number;
}

// ─── AI Extraction (Phase 3) ──────────────────────────────────────────────────
export interface ExtractedTable {
  title?: string;
  pageNumber: number;
  headers: string[];
  rows: string[][];
}

export interface ExtractedChainage {
  startKm: string;
  endKm?: string;
  lengthKm?: number;
  description: string;
  section?: string;
  pageNumber: number;
}

export interface ExtractedStructure {
  type: string;
  chainage: string;
  spanArrangement?: string;
  width?: string;
  proposedWork?: string;
  pageNumber: number;
}

export interface ExtractedQuantity {
  itemCode?: string;
  description: string;
  unit?: string;
  quantity?: string;
  rate?: string;
  amount?: string;
  pageNumber: number;
}

export interface ExtractedDesignParam {
  parameter: string;
  value: string;
  unit?: string;
  ircReference?: string;
  chainageRange?: string;
  pageNumber: number;
}

export interface ExtractedDocumentData {
  id: string;
  documentId: string;
  projectId: string;
  ownerId: string;
  fileName: string;
  category: DocumentCategory;
  summary: string;
  tables: ExtractedTable[];
  chainages: ExtractedChainage[];
  structures: ExtractedStructure[];
  quantities: ExtractedQuantity[];
  designParams: ExtractedDesignParam[];
  missingSections: string[];
  provider: "gemini" | "groq" | "heuristic";
  extractedAt: Date;
  /** Partial-extraction notes (windows skipped, budget hit, …). */
  extractionWarnings?: string[];
  /** Share of the document's pages actually analysed (0–100). */
  coveragePct?: number;
}

// ─── Report (Phase 7) ─────────────────────────────────────────────────────────
export type ApprovalStatus =
  | "Approved with Minor Comments"
  | "Conditional Approval"
  | "Revision Required";

export interface GeneratedReport {
  id: string;
  projectId: string;
  ownerId: string;
  projectName: string;
  highwayCode: string;
  executiveSummary: string;
  keyRisks: string[];
  recommendations: string[];
  approvalStatus: ApprovalStatus;
  consistencyScore: number;
  generatedAt: Date;
}

// ─── Observation ──────────────────────────────────────────────────────────────
export type CheckType =
  | "technical"
  | "schedule"
  | "completeness"
  | "consistency"
  | "quantity";

export type Severity = "critical" | "major" | "minor" | "advisory";

export type ObservationStatus =
  | "open"
  | "accepted"
  | "rejected"
  | "edited"
  | "resolved"
  | "waived";

export interface Observation {
  id: string;
  projectId: string;
  checkType: CheckType;
  severity: Severity;
  title: string;
  description: string;
  sourceDoc: string;
  sourcePage?: string;
  sourceTable?: string;
  sourceClause?: string;
  extractedValue?: string;
  requiredValue?: string;
  codeReference?: string;
  suggestedAction?: string;
  evidenceQuote?: string;
  confidence?: number;
  reviewerName?: string;
  reviewedAt?: Date;
  reviewNote?: string;
  createdAt: Date;
  status: ObservationStatus;
}

// ─── UI helpers ───────────────────────────────────────────────────────────────
export const SEVERITY_CONFIG: Record<
  Severity,
  { label: string; color: string; bg: string; border: string; glow: string }
> = {
  critical: {
    label: "Critical",
    color: "text-red-400",
    bg: "bg-red-500/10",
    border: "border-red-500/30",
    glow: "shadow-red-500/20",
  },
  major: {
    label: "Major",
    color: "text-orange-400",
    bg: "bg-orange-500/10",
    border: "border-orange-500/30",
    glow: "shadow-orange-500/20",
  },
  minor: {
    label: "Minor",
    color: "text-yellow-400",
    bg: "bg-yellow-500/10",
    border: "border-yellow-500/30",
    glow: "shadow-yellow-500/20",
  },
  advisory: {
    label: "Advisory",
    color: "text-blue-400",
    bg: "bg-blue-500/10",
    border: "border-blue-500/30",
    glow: "shadow-blue-500/20",
  },
};

export const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  dpr: "DPR Report",
  schedule_a: "Schedule A",
  schedule_b: "Schedule B",
  schedule_c: "Schedule C",
  schedule_d: "Schedule D",
  boq: "Bill of Quantities",
  cost_estimate: "Cost Estimate",
  drawing: "Drawing",
  other: "Other",
};
