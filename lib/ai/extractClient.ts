import {
  getDocumentChunks,
  saveExtractedData,
} from "@/lib/firebase/firestore";
import { authFetch } from "@/lib/firebase/authFetch";
import { planExtraction } from "@/lib/ai/extractors/windowing";
import type { ExtractedDocumentData, ProjectDocument } from "@/lib/types";

export async function runDocumentExtraction(
  doc: ProjectDocument
): Promise<{
  updatedDoc: ProjectDocument;
  extracted: ExtractedDocumentData;
}> {
  const chunks = await getDocumentChunks(doc.id, doc.ownerId);

  const inputChunks = chunks.map((c) => ({
    chunkIndex: c.chunkIndex,
    pageNumber: c.pageNumber,
    text: c.text,
  }));

  // Send only the text windows the model will actually read: keeps the request small
  // (hosting body limits) and tells the server how much of the document was covered.
  const plan = planExtraction(inputChunks);
  const sent = plan.batches.flat();

  const res = await authFetch("/api/documents/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileName: doc.fileName,
      category: doc.category,
      chunks: sent,
      sampling: { coveragePct: plan.coveragePct, warnings: plan.warnings },
    }),
  });

  const json = (await res.json()) as {
    success?: boolean;
    extracted?: Omit<
      ExtractedDocumentData,
      "id" | "documentId" | "projectId" | "ownerId" | "extractedAt"
    >;
    error?: string;
  };

  if (!res.ok || !json.success || !json.extracted) {
    throw new Error(json.error || "AI extraction failed");
  }

  const saved = await saveExtractedData(
    doc.id,
    doc.projectId,
    doc.ownerId,
    json.extracted
  );

  return {
    updatedDoc: {
      ...doc,
      status: "extracted",
      extractedAt: saved.extractedAt,
    },
    extracted: saved,
  };
}
