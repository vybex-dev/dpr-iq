import { generateStructuredJSON, type LLMProvider } from "@/lib/ai/llm";
import type {
  ExtractedChainage,
  ExtractedStructure,
  ExtractedDesignParam,
} from "@/lib/types";
import type { InputChunk } from "./tableExtractor";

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

function heuristicChainages(chunks: InputChunk[]): ExtractedChainage[] {
  const found: ExtractedChainage[] = [];
  const seen = new Set<string>();
  const regex = /(?:km|ch\.?)\s*(\d+\s*\+\s*\d{3})\s*(?:to|-|–)\s*(?:km|ch\.?)?\s*(\d+\s*\+\s*\d{3})/gi;

  for (const chunk of chunks) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(chunk.text)) !== null) {
      const startKm = match[1].replace(/\s+/g, "");
      const endKm = match[2].replace(/\s+/g, "");
      const key = `${startKm}-${endKm}`;
      if (!seen.has(key)) {
        seen.add(key);
        found.push({
          startKm: `Km ${startKm}`,
          endKm: `Km ${endKm}`,
          description: "Chainage stretch detected in document",
          pageNumber: chunk.pageNumber,
        });
      }
      if (found.length >= 25) return found;
    }
  }
  return found;
}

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
  const sampleText = chunks
    .slice(0, 14)
    .map((c) => `[Page ${c.pageNumber}]\n${c.text}`)
    .join("\n\n---\n\n")
    .slice(0, 26000);

  try {
    const { data, provider } = await generateStructuredJSON<{
      summary?: string;
      chainages?: ExtractedChainage[];
      structures?: ExtractedStructure[];
      designParams?: ExtractedDesignParam[];
      missingSections?: string[];
    }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: `Document: ${fileName}\n\n${sampleText}`,
    });

    return {
      summary: data.summary || `Extracted intelligence from ${fileName}.`,
      chainages: Array.isArray(data.chainages) ? data.chainages : [],
      structures: Array.isArray(data.structures) ? data.structures : [],
      designParams: Array.isArray(data.designParams) ? data.designParams : [],
      missingSections: Array.isArray(data.missingSections)
        ? data.missingSections
        : [],
      provider,
    };
  } catch {
    return {
      summary: `Heuristic extraction completed for ${fileName}.`,
      chainages: heuristicChainages(chunks),
      structures: [],
      designParams: [],
      missingSections: [],
      provider: "heuristic",
    };
  }
}
