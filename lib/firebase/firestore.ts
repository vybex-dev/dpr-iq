import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  writeBatch,
  serverTimestamp,
  Timestamp,
  increment,
} from "firebase/firestore";
import { db } from "./config";
import type {
  Project,
  ProjectDocument,
  DocumentChunk,
  DocumentCategory,
  DocumentStatus,
  ExtractedDocumentData,
  Observation,
  ObservationStatus,
  GeneratedReport,
} from "@/lib/types";

function toDate(val: unknown): Date {
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  if (typeof val === "string" || typeof val === "number") return new Date(val);
  return new Date();
}

// ─── Projects ─────────────────────────────────────────────────────────────────

export interface CreateProjectInput {
  name: string;
  highwayCode: string;
  description?: string;
}

export async function createProject(
  ownerId: string,
  input: CreateProjectInput
): Promise<Project> {
  const now = new Date();
  const payload = {
    name: input.name.trim(),
    highwayCode: input.highwayCode.trim().toUpperCase(),
    description: input.description?.trim() ?? "",
    ownerId,
    status: "idle" as const,
    consistencyScore: 0,
    documentCount: 0,
    observationCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const ref = await addDoc(collection(db, "projects"), payload);

  return {
    id: ref.id,
    name: payload.name,
    highwayCode: payload.highwayCode,
    description: payload.description,
    ownerId,
    status: "idle",
    consistencyScore: 0,
    documentCount: 0,
    observationCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export async function getUserProjects(ownerId: string): Promise<Project[]> {
  const q = query(collection(db, "projects"), where("ownerId", "==", ownerId));
  const snap = await getDocs(q);
  const projects: Project[] = snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: data.name ?? "Untitled Project",
      highwayCode: data.highwayCode ?? "",
      description: data.description ?? "",
      ownerId: data.ownerId,
      status: data.status ?? "idle",
      consistencyScore: data.consistencyScore ?? 0,
      documentCount: data.documentCount ?? 0,
      observationCount: data.observationCount ?? 0,
      createdAt: toDate(data.createdAt),
      updatedAt: toDate(data.updatedAt),
    };
  });

  return projects.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

export async function getProject(projectId: string): Promise<Project | null> {
  const snap = await getDoc(doc(db, "projects", projectId));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    id: snap.id,
    name: data.name ?? "Untitled Project",
    highwayCode: data.highwayCode ?? "",
    description: data.description ?? "",
    ownerId: data.ownerId,
    status: data.status ?? "idle",
    consistencyScore: data.consistencyScore ?? 0,
    documentCount: data.documentCount ?? 0,
    observationCount: data.observationCount ?? 0,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export async function deleteProject(projectId: string): Promise<void> {
  await deleteDoc(doc(db, "projects", projectId));
}

// ─── Documents ────────────────────────────────────────────────────────────────

export interface CreateDocumentInput {
  projectId: string;
  ownerId: string;
  fileName: string;
  fileType: string;
  fileURL: string;
  storagePath?: string;
  fileSizeBytes: number;
  category: DocumentCategory;
  status?: DocumentStatus;
}

export async function createDocumentRecord(
  input: CreateDocumentInput
): Promise<ProjectDocument> {
  const now = new Date();
  const payload = {
    projectId: input.projectId,
    ownerId: input.ownerId,
    fileName: input.fileName,
    fileType: input.fileType,
    fileURL: input.fileURL,
    storagePath: input.storagePath ?? "",
    fileSizeBytes: input.fileSizeBytes,
    category: input.category,
    status: input.status ?? ("parsing" as DocumentStatus),
    pageCount: 0,
    chunkCount: 0,
    uploadedAt: serverTimestamp(),
  };

  const ref = await addDoc(collection(db, "documents"), payload);

  // Increment project documentCount
  await updateDoc(doc(db, "projects", input.projectId), {
    documentCount: increment(1),
    updatedAt: serverTimestamp(),
  }).catch(() => {});

  return {
    id: ref.id,
    projectId: input.projectId,
    ownerId: input.ownerId,
    fileName: input.fileName,
    fileType: input.fileType,
    fileURL: input.fileURL,
    storagePath: input.storagePath,
    fileSizeBytes: input.fileSizeBytes,
    category: input.category,
    status: payload.status,
    pageCount: 0,
    chunkCount: 0,
    uploadedAt: now,
  };
}

function mapDocumentSnap(
  d: { id: string; data: () => Record<string, unknown> }
): ProjectDocument {
  const data = d.data();
  return {
    id: d.id,
    projectId: String(data.projectId ?? ""),
    ownerId: String(data.ownerId ?? ""),
    fileName: String(data.fileName ?? "document"),
    fileType: String(data.fileType ?? "application/pdf"),
    fileURL: String(data.fileURL ?? ""),
    storagePath: data.storagePath ? String(data.storagePath) : undefined,
    fileSizeBytes: Number(data.fileSizeBytes ?? 0),
    category: (data.category as DocumentCategory) ?? "other",
    status: (data.status as DocumentStatus) ?? "ready",
    pageCount: typeof data.pageCount === "number" ? data.pageCount : undefined,
    chunkCount: typeof data.chunkCount === "number" ? data.chunkCount : undefined,
    errorMessage: data.errorMessage ? String(data.errorMessage) : undefined,
    extractedAt: data.extractedAt ? toDate(data.extractedAt) : undefined,
    uploadedAt: toDate(data.uploadedAt),
  };
}

export async function getProjectDocuments(
  projectId: string,
  ownerId: string
): Promise<ProjectDocument[]> {
  const q = query(
    collection(db, "documents"),
    where("projectId", "==", projectId),
    where("ownerId", "==", ownerId)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map(mapDocumentSnap)
    .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
}

export async function getUserDocuments(
  ownerId: string
): Promise<ProjectDocument[]> {
  const q = query(collection(db, "documents"), where("ownerId", "==", ownerId));
  const snap = await getDocs(q);
  return snap.docs
    .map(mapDocumentSnap)
    .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
}

export async function updateDocumentRecord(
  documentId: string,
  updates: Partial<{
    status: DocumentStatus;
    pageCount: number;
    chunkCount: number;
    errorMessage: string;
    extractedAt: Date;
    category: DocumentCategory;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { ...updates };
  if (updates.extractedAt) {
    payload.extractedAt = serverTimestamp();
  }
  await updateDoc(doc(db, "documents", documentId), payload);
}

export async function deleteDocumentRecord(
  documentId: string,
  projectId: string,
  ownerId?: string
): Promise<void> {
  // Delete associated chunks in batches
  const chunksQuery = ownerId
    ? query(
        collection(db, "document_chunks"),
        where("documentId", "==", documentId),
        where("ownerId", "==", ownerId)
      )
    : query(
        collection(db, "document_chunks"),
        where("documentId", "==", documentId)
      );
  const chunksSnap = await getDocs(chunksQuery);
  if (!chunksSnap.empty) {
    const docs = chunksSnap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((c) => batch.delete(c.ref));
      await batch.commit();
    }
  }

  await deleteDoc(doc(db, "documents", documentId));

  if (projectId) {
    await updateDoc(doc(db, "projects", projectId), {
      documentCount: increment(-1),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }
}

// ─── Document Chunks ──────────────────────────────────────────────────────────

export interface RawChunk {
  chunkIndex: number;
  pageNumber: number;
  text: string;
  charCount: number;
}

export async function saveDocumentChunks(
  projectId: string,
  documentId: string,
  ownerId: string,
  chunks: RawChunk[]
): Promise<void> {
  const col = collection(db, "document_chunks");
  for (let i = 0; i < chunks.length; i += 400) {
    const batch = writeBatch(db);
    const slice = chunks.slice(i, i + 400);
    for (const chunk of slice) {
      const ref = doc(col);
      batch.set(ref, {
        documentId,
        projectId,
        ownerId,
        chunkIndex: chunk.chunkIndex,
        pageNumber: chunk.pageNumber,
        text: chunk.text,
        charCount: chunk.charCount,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }
}

export async function getDocumentChunks(
  documentId: string,
  ownerId?: string
): Promise<DocumentChunk[]> {
  const q = ownerId
    ? query(
        collection(db, "document_chunks"),
        where("documentId", "==", documentId),
        where("ownerId", "==", ownerId)
      )
    : query(
        collection(db, "document_chunks"),
        where("documentId", "==", documentId)
      );
  const snap = await getDocs(q);
  const chunks: DocumentChunk[] = snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      documentId: String(data.documentId ?? ""),
      projectId: String(data.projectId ?? ""),
      ownerId: String(data.ownerId ?? ""),
      chunkIndex: Number(data.chunkIndex ?? 0),
      pageNumber: Number(data.pageNumber ?? 1),
      text: String(data.text ?? ""),
      charCount: Number(data.charCount ?? 0),
    };
  });

  return chunks.sort((a, b) => a.chunkIndex - b.chunkIndex);
}

// ─── Extracted Document Data (Phase 3) ────────────────────────────────────────

export async function saveExtractedData(
  documentId: string,
  projectId: string,
  ownerId: string,
  payload: Omit<
    ExtractedDocumentData,
    "id" | "documentId" | "projectId" | "ownerId" | "extractedAt"
  >
): Promise<ExtractedDocumentData> {
  const now = new Date();
  const docRef = doc(db, "extracted_data", documentId);

  await setDoc(docRef, {
    documentId,
    projectId,
    ownerId,
    ...payload,
    extractedAt: serverTimestamp(),
  });

  await updateDocumentRecord(documentId, {
    status: "extracted",
    extractedAt: now,
  });

  return {
    id: documentId,
    documentId,
    projectId,
    ownerId,
    ...payload,
    extractedAt: now,
  };
}

export async function getExtractedDataByDocument(
  documentId: string
): Promise<ExtractedDocumentData | null> {
  const snap = await getDoc(doc(db, "extracted_data", documentId));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    id: snap.id,
    documentId: String(data.documentId ?? documentId),
    projectId: String(data.projectId ?? ""),
    ownerId: String(data.ownerId ?? ""),
    fileName: String(data.fileName ?? ""),
    category: (data.category as DocumentCategory) ?? "other",
    summary: String(data.summary ?? ""),
    tables: Array.isArray(data.tables) ? data.tables : [],
    chainages: Array.isArray(data.chainages) ? data.chainages : [],
    structures: Array.isArray(data.structures) ? data.structures : [],
    quantities: Array.isArray(data.quantities) ? data.quantities : [],
    designParams: Array.isArray(data.designParams) ? data.designParams : [],
    missingSections: Array.isArray(data.missingSections)
      ? data.missingSections
      : [],
    provider: data.provider ?? "gemini",
    extractedAt: toDate(data.extractedAt),
    extractionWarnings: Array.isArray(data.extractionWarnings)
      ? data.extractionWarnings.map(String)
      : undefined,
    coveragePct: typeof data.coveragePct === "number" ? data.coveragePct : undefined,
  };
}

export async function getExtractedDataByProject(
  projectId: string,
  ownerId: string
): Promise<ExtractedDocumentData[]> {
  const q = query(
    collection(db, "extracted_data"),
    where("projectId", "==", projectId),
    where("ownerId", "==", ownerId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      documentId: String(data.documentId ?? d.id),
      projectId: String(data.projectId ?? projectId),
      ownerId: String(data.ownerId ?? ownerId),
      fileName: String(data.fileName ?? ""),
      category: (data.category as DocumentCategory) ?? "other",
      summary: String(data.summary ?? ""),
      tables: Array.isArray(data.tables) ? data.tables : [],
      chainages: Array.isArray(data.chainages) ? data.chainages : [],
      structures: Array.isArray(data.structures) ? data.structures : [],
      quantities: Array.isArray(data.quantities) ? data.quantities : [],
      designParams: Array.isArray(data.designParams) ? data.designParams : [],
      missingSections: Array.isArray(data.missingSections)
        ? data.missingSections
        : [],
      provider: data.provider ?? "gemini",
      extractedAt: toDate(data.extractedAt),
      extractionWarnings: Array.isArray(data.extractionWarnings)
        ? data.extractionWarnings.map(String)
        : undefined,
      coveragePct: typeof data.coveragePct === "number" ? data.coveragePct : undefined,
    };
  });
}

// ─── Observations (Phase 4) ───────────────────────────────────────────────────

export type NewObservationInput = Omit<
  Observation,
  "id" | "projectId" | "createdAt" | "status"
>;

export async function saveValidationResults(
  projectId: string,
  ownerId: string,
  items: NewObservationInput[],
  consistencyScore: number
): Promise<Observation[]> {
  // Remove previous observations for this project before saving fresh run
  const existingSnap = await getDocs(
    query(
      collection(db, "observations"),
      where("projectId", "==", projectId),
      where("ownerId", "==", ownerId)
    )
  );
  if (!existingSnap.empty) {
    for (let i = 0; i < existingSnap.docs.length; i += 400) {
      const batch = writeBatch(db);
      existingSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }

  const now = new Date();
  const saved: Observation[] = [];
  const col = collection(db, "observations");

  for (let i = 0; i < items.length; i += 400) {
    const batch = writeBatch(db);
    const slice = items.slice(i, i + 400);
    for (const item of slice) {
      const ref = doc(col);
      batch.set(ref, {
        ...item,
        projectId,
        ownerId,
        status: "open",
        createdAt: serverTimestamp(),
      });
      saved.push({
        ...item,
        id: ref.id,
        projectId,
        status: "open",
        createdAt: now,
      });
    }
    await batch.commit();
  }

  await updateDoc(doc(db, "projects", projectId), {
    status: "done",
    consistencyScore,
    observationCount: saved.length,
    updatedAt: serverTimestamp(),
  }).catch(() => {});

  return saved;
}

function mapObservationSnap(d: {
  id: string;
  data: () => Record<string, unknown>;
}): Observation {
  const data = d.data();
  return {
    id: d.id,
    projectId: String(data.projectId ?? ""),
    checkType: (data.checkType as Observation["checkType"]) ?? "technical",
    severity: (data.severity as Observation["severity"]) ?? "advisory",
    title: String(data.title ?? ""),
    description: String(data.description ?? ""),
    sourceDoc: String(data.sourceDoc ?? ""),
    sourcePage: data.sourcePage ? String(data.sourcePage) : undefined,
    sourceTable: data.sourceTable ? String(data.sourceTable) : undefined,
    sourceClause: data.sourceClause ? String(data.sourceClause) : undefined,
    extractedValue: data.extractedValue
      ? String(data.extractedValue)
      : undefined,
    requiredValue: data.requiredValue
      ? String(data.requiredValue)
      : undefined,
    codeReference: data.codeReference
      ? String(data.codeReference)
      : undefined,
    suggestedAction: data.suggestedAction
      ? String(data.suggestedAction)
      : undefined,
    evidenceQuote: data.evidenceQuote
      ? String(data.evidenceQuote)
      : undefined,
    confidence:
      typeof data.confidence === "number" ? data.confidence : undefined,
    reviewerName: data.reviewerName
      ? String(data.reviewerName)
      : undefined,
    reviewedAt: data.reviewedAt ? toDate(data.reviewedAt) : undefined,
    reviewNote: data.reviewNote ? String(data.reviewNote) : undefined,
    createdAt: toDate(data.createdAt),
    status: (data.status as ObservationStatus) ?? "open",
  };
}

export async function getProjectObservations(
  projectId: string,
  ownerId: string
): Promise<Observation[]> {
  const q = query(
    collection(db, "observations"),
    where("projectId", "==", projectId),
    where("ownerId", "==", ownerId)
  );
  const snap = await getDocs(q);
  return snap.docs.map(mapObservationSnap);
}

export async function getUserObservations(
  ownerId: string
): Promise<Observation[]> {
  const q = query(
    collection(db, "observations"),
    where("ownerId", "==", ownerId)
  );
  const snap = await getDocs(q);
  return snap.docs.map(mapObservationSnap);
}

export async function updateObservationStatus(
  observationId: string,
  status: ObservationStatus
): Promise<void> {
  await updateDoc(doc(db, "observations", observationId), { status });
}

export interface ObservationReviewInput {
  status: ObservationStatus;
  reviewerName: string;
  reviewNote?: string;
  title?: string;
  description?: string;
  severity?: Observation["severity"];
  suggestedAction?: string;
}

export async function reviewObservation(
  observationId: string,
  input: ObservationReviewInput
): Promise<void> {
  const payload: Record<string, unknown> = {
    status: input.status,
    reviewerName: input.reviewerName,
    reviewedAt: serverTimestamp(),
  };
  if (input.reviewNote !== undefined) payload.reviewNote = input.reviewNote;
  if (input.title !== undefined) payload.title = input.title;
  if (input.description !== undefined) payload.description = input.description;
  if (input.severity !== undefined) payload.severity = input.severity;
  if (input.suggestedAction !== undefined) {
    payload.suggestedAction = input.suggestedAction;
  }
  await updateDoc(doc(db, "observations", observationId), payload);
}

// ─── Reports (Phase 7) ────────────────────────────────────────────────────────

export async function saveGeneratedReport(
  projectId: string,
  ownerId: string,
  payload: Omit<GeneratedReport, "id" | "projectId" | "ownerId" | "generatedAt">
): Promise<GeneratedReport> {
  const now = new Date();
  await setDoc(doc(db, "reports", projectId), {
    projectId,
    ownerId,
    ...payload,
    generatedAt: serverTimestamp(),
  });

  return {
    id: projectId,
    projectId,
    ownerId,
    ...payload,
    generatedAt: now,
  };
}

export async function getProjectReport(
  projectId: string
): Promise<GeneratedReport | null> {
  const snap = await getDoc(doc(db, "reports", projectId));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    id: snap.id,
    projectId: String(data.projectId ?? projectId),
    ownerId: String(data.ownerId ?? ""),
    projectName: String(data.projectName ?? ""),
    highwayCode: String(data.highwayCode ?? ""),
    executiveSummary: String(data.executiveSummary ?? ""),
    keyRisks: Array.isArray(data.keyRisks) ? data.keyRisks : [],
    recommendations: Array.isArray(data.recommendations)
      ? data.recommendations
      : [],
    approvalStatus: data.approvalStatus ?? "Conditional Approval",
    consistencyScore: Number(data.consistencyScore ?? 0),
    generatedAt: toDate(data.generatedAt),
  };
}
