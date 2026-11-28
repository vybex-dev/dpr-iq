import {
  getDocumentChunks,
  saveExtractedData,
} from "@/lib/firebase/firestore";
import type { ExtractedDocumentData, ProjectDocument } from "@/lib/types";

export async function runDocumentExtraction(
  doc: ProjectDocument
): Promise<{
  updatedDoc: ProjectDocument;
  extracted: ExtractedDocumentData;
}> {
  const chunks = await getDocumentChunks(doc.id, doc.ownerId);

  const res = await fetch("/api/documents/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileName: doc.fileName,
      category: doc.category,
      chunks: chunks.map((c) => ({
        chunkIndex: c.chunkIndex,
        pageNumber: c.pageNumber,
        text: c.text,
      })),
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
