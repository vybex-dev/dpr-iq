import { generateStructuredJSON, type LLMProvider } from "@/lib/ai/llm";
import type {
  ExtractedChainage,
  ExtractedStructure,
  ExtractedDesignParam,
} from "@/lib/types";
import {
  batchChunksByCharLimit,
  runWithConcurrency,
  type InputChunk,
} from "./tableExtractor";

const SYSTEM_PROMPT = `You are a senior NHAI highway engineer analyzing a Detailed Project Report (DPR) or Technical Schedule.
Extract:
1. "summary": 2-3 sentence executive summary of what this document covers.
2. "chainages": chainage stretches/sections (e.g. Km 0+000 to Km 12+500).
3. "structures": bridges (major/minor), culverts (box/pipe/slab), ROBs, RUBs, VUPs, flyovers, retaining walls.
4. "designParams": geometric/pavement design parameters (design speed, ROW, carriageway width, shoulder width, camber, superelevation, gradient, crust thickness, IRC references like IRC:38, IRC:73, IRC:SP:84).
5. "missingSections": any expected sections/fields that appear blank, "TBD", "to be decided", or missing.

Return strictly valid JSON:
{
  "summary": "string",
  "chainages": [{"startKm": "string", "endKm": "string", "lengthKm": number, "description": "string", "section": "string", "pageNumber": number}],
  "structures": [{"type": "string", "chainage": "string", "spanArrangement": "string", "width": "string", "proposedWork": "string", "pageNumber": number}],
  "designParams": [{"parameter": "string", "value": "string", "unit": "string", "ircReference": "string", "chainageRange": "string", "pageNumber": number}],
  "missingSections": ["string"]
}`;

export async function extractChainagesAndStructures(
  chunks: InputChunk[],
  fileName: string
): Promise<{
  summary: string;
  chainages: ExtractedChainage[];
  structures: ExtractedStructure[];
  designParams: ExtractedDesignParam[];
  missingSections: string[];
  provider: LLMProvider;
}> {
  const batches = batchChunksByCharLimit(chunks, 24000);
  if (batches.length === 0) {
    throw new Error(
      `No text chunks available for chainage/structure extraction (${fileName})`
    );
  }

  const settled = await runWithConcurrency(batches, 3, async (batch) => {
    const sampleText = batch
      .map((c) => `[Page ${c.pageNumber}]\n${c.text}`)
      .join("\n\n---\n\n")
      .slice(0, 24500);

    return generateStructuredJSON<{
      summary?: string;
      chainages?: ExtractedChainage[];
      structures?: ExtractedStructure[];
      designParams?: ExtractedDesignParam[];
      missingSections?: string[];
    }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: `Document: ${fileName}\n\n${sampleText}`,
    });
  });

  const summaries: string[] = [];
  const chainages: ExtractedChainage[] = [];
  const structures: ExtractedStructure[] = [];
  const designParams: ExtractedDesignParam[] = [];
  const missingSectionsSet = new Set<string>();

  const seenChainages = new Set<string>();
  const seenStructures = new Set<string>();
  const seenParams = new Set<string>();
  const errors: string[] = [];
  let provider: LLMProvider = "groq";
  let successes = 0;

  for (const res of settled) {
    if (res.status === "rejected") {
      errors.push(res.reason instanceof Error ? res.reason.message : String(res.reason));
      continue;
    }
    successes++;
    if (res.value.provider === "gemini") provider = "gemini";
    const data = res.value.data;

    if (data.summary?.trim() && !summaries.includes(data.summary.trim())) {
      summaries.push(data.summary.trim());
    }

    if (Array.isArray(data.chainages)) {
      for (const ch of data.chainages) {
        const key = `${ch.startKm}-${ch.endKm ?? ""}-${ch.pageNumber}`;
        if (!seenChainages.has(key)) {
          seenChainages.add(key);
          chainages.push(ch);
        }
      }
    }

    if (Array.isArray(data.structures)) {
      for (const st of data.structures) {
        const key = `${st.type}-${st.chainage}-${st.pageNumber}`;
        if (!seenStructures.has(key)) {
          seenStructures.add(key);
          structures.push(st);
        }
      }
    }

    if (Array.isArray(data.designParams)) {
      for (const dp of data.designParams) {
        const key = `${dp.parameter}-${dp.value}-${dp.pageNumber}`;
        if (!seenParams.has(key)) {
          seenParams.add(key);
          designParams.push(dp);
        }
      }
    }

    if (Array.isArray(data.missingSections)) {
      for (const ms of data.missingSections) {
        if (ms?.trim()) missingSectionsSet.add(ms.trim());
      }
    }
  }

  if (successes === 0) {
    throw new Error(
      `Chainage/structure extraction failed for ${fileName}: ${errors[0] || "All batches failed"}`
    );
  }

  return {
    summary:
      summaries.slice(0, 2).join(" ") ||
      `Extracted intelligence from ${fileName}.`,
    chainages,
    structures,
    designParams,
    missingSections: Array.from(missingSectionsSet),
    provider,
  };
}
