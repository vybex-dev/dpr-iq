import { extractTables, type InputChunk } from "./tableExtractor";
import { extractChainagesAndStructures } from "./chainageExtractor";
import { extractQuantities } from "./quantityExtractor";
import { planExtraction } from "./windowing";
import type { DocumentCategory, ExtractedDocumentData } from "@/lib/types";
import type { LLMProvider } from "@/lib/ai/llm";

export type ExtractionPayload = Omit<
  ExtractedDocumentData,
  "id" | "documentId" | "projectId" | "ownerId" | "extractedAt"
>;

export async function extractDocumentIntelligence(
  chunks: InputChunk[],
  meta: {
    fileName: string;
    category: DocumentCategory;
    /** Set when the caller already sampled the document (coverage of what was sent). */
    sampling?: { coveragePct: number; warnings: string[] };
  }
): Promise<ExtractionPayload> {
  if (chunks.length === 0) {
    throw new Error(`No extractable text chunks found in ${meta.fileName}.`);
  }

  // One window plan and one time budget shared by the three extractors.
  const plan = planExtraction(chunks);

  const [tableRes, chainageRes, quantityRes] = await Promise.all([
    extractTables(chunks, meta.fileName, plan),
    extractChainagesAndStructures(chunks, meta.fileName, plan),
    extractQuantities(chunks, meta.fileName, plan),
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
    extractionWarnings: [...(meta.sampling?.warnings ?? []), ...plan.warnings],
    coveragePct: Math.round((plan.coveragePct * (meta.sampling?.coveragePct ?? 100)) / 100),
  };
}
