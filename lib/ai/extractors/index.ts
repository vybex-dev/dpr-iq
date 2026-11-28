import { extractTables, type InputChunk } from "./tableExtractor";
import { extractChainagesAndStructures } from "./chainageExtractor";
import { extractQuantities } from "./quantityExtractor";
import type { DocumentCategory, ExtractedDocumentData } from "@/lib/types";
import type { LLMProvider } from "@/lib/ai/llm";

export type ExtractionPayload = Omit<
  ExtractedDocumentData,
  "id" | "documentId" | "projectId" | "ownerId" | "extractedAt"
>;

export async function extractDocumentIntelligence(
  chunks: InputChunk[],
  meta: { fileName: string; category: DocumentCategory }
): Promise<ExtractionPayload> {
  if (chunks.length === 0) {
    return {
      fileName: meta.fileName,
      category: meta.category,
      summary: "No extractable text chunks found in document.",
      tables: [],
      chainages: [],
      structures: [],
      quantities: [],
      designParams: [],
      missingSections: [],
      provider: "heuristic",
    };
  }

  const [tableRes, chainageRes, quantityRes] = await Promise.all([
    extractTables(chunks, meta.fileName),
    extractChainagesAndStructures(chunks, meta.fileName),
    extractQuantities(chunks, meta.fileName),
  ]);

  const providers: LLMProvider[] = [
    chainageRes.provider,
    tableRes.provider,
    quantityRes.provider,
  ];
  const provider: LLMProvider = providers.includes("gemini")
    ? "gemini"
    : providers.includes("groq")
    ? "groq"
    : "heuristic";

  return {
    fileName: meta.fileName,
    category: meta.category,
    summary: chainageRes.summary,
    tables: tableRes.tables,
    chainages: chainageRes.chainages,
    structures: chainageRes.structures,
    quantities: quantityRes.quantities,
    designParams: chainageRes.designParams,
    missingSections: chainageRes.missingSections,
    provider,
  };
}
