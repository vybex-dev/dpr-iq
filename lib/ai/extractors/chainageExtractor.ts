import { generateStructuredJSON, type LLMProvider } from "@/lib/ai/llm";
import type {
  ExtractedChainage,
  ExtractedStructure,
  ExtractedDesignParam,
} from "@/lib/types";
import { allNumbersGrounded, chainageInText, locatePage } from "@/lib/ai/grounding";
import { type InputChunk } from "./chunking";
import { pageMap, planExtraction, runPlanned, windowText, type ExtractionPlan } from "./windowing";

const SYSTEM_PROMPT = `You are a senior NHAI highway engineer analyzing a Detailed Project Report (DPR) or Technical Schedule.
Extract:
1. "summary": 2-3 sentence executive summary of what this document covers.
2. "chainages": chainage stretches/sections (e.g. Km 0+000 to Km 12+500).
3. "structures": bridges (major/minor), culverts (box/pipe/slab), ROBs, RUBs, VUPs, flyovers, retaining walls.
4. "designParams": geometric/pavement design parameters (design speed, ROW, carriageway width, shoulder width, camber, superelevation, gradient, crust thickness, IRC references like IRC:38, IRC:73, IRC:SP:84).
5. "missingSections": any expected sections/fields that appear blank, "TBD", "to be decided", or missing.

Copy values exactly as printed in the text; never infer or compute them. Use the page marker "[Page N]" the value appears under.
Return strictly valid JSON:
{
  "summary": "string",
  "chainages": [{"startKm": "string", "endKm": "string", "lengthKm": number, "description": "string", "section": "string", "pageNumber": number}],
  "structures": [{"type": "string", "chainage": "string", "spanArrangement": "string", "width": "string", "proposedWork": "string", "pageNumber": number}],
  "designParams": [{"parameter": "string", "value": "string", "unit": "string", "ircReference": "string", "chainageRange": "string", "pageNumber": number}],
  "missingSections": ["string"]
}`;

type Raw = {
  summary?: string;
  chainages?: ExtractedChainage[];
  structures?: ExtractedStructure[];
  designParams?: ExtractedDesignParam[];
  missingSections?: string[];
};

export async function extractChainagesAndStructures(
  chunks: InputChunk[],
  fileName: string,
  plan: ExtractionPlan = planExtraction(chunks)
): Promise<{
  summary: string;
  chainages: ExtractedChainage[];
  structures: ExtractedStructure[];
  designParams: ExtractedDesignParam[];
  missingSections: string[];
  provider: LLMProvider;
}> {
  if (plan.batches.length === 0) {
    throw new Error(`No text chunks available for chainage/structure extraction (${fileName})`);
  }

  const { results, errors } = await runPlanned(plan, "Chainages/structures/parameters", (batch) =>
    generateStructuredJSON<Raw>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: `Document: ${fileName}\n\n${windowText(batch, 24500)}`,
    }).then((r) => ({ r, batch }))
  );

  const summaries: string[] = [];
  const chainages: ExtractedChainage[] = [];
  const structures: ExtractedStructure[] = [];
  const designParams: ExtractedDesignParam[] = [];
  const missingSectionsSet = new Set<string>();
  const seenChainages = new Set<string>();
  const seenStructures = new Set<string>();
  const seenParams = new Set<string>();
  let provider: LLMProvider = "groq";
  let dropped = 0;

  for (const { value } of results) {
    const { r, batch } = value;
    if (r.provider === "gemini") provider = "gemini";
    const data = r.data;
    const pages = pageMap(batch);

    if (data.summary?.trim() && !summaries.includes(data.summary.trim())) {
      summaries.push(data.summary.trim());
    }

    for (const ch of Array.isArray(data.chainages) ? data.chainages : []) {
      const page = locatePage(
        pages,
        ch.pageNumber,
        (t) => chainageInText(ch.startKm, t) && (!ch.endKm || chainageInText(ch.endKm, t))
      );
      if (page === null) {
        dropped++;
        continue;
      }
      const item = { ...ch, pageNumber: page };
      const key = `${item.startKm}-${item.endKm ?? ""}-${item.pageNumber}`;
      if (!seenChainages.has(key)) {
        seenChainages.add(key);
        chainages.push(item);
      }
    }

    for (const st of Array.isArray(data.structures) ? data.structures : []) {
      const page = locatePage(pages, st.pageNumber, (t) => chainageInText(st.chainage, t));
      if (page === null) {
        dropped++;
        continue;
      }
      const item = { ...st, pageNumber: page };
      const key = `${item.type}-${item.chainage}-${item.pageNumber}`;
      if (!seenStructures.has(key)) {
        seenStructures.add(key);
        structures.push(item);
      }
    }

    for (const dp of Array.isArray(data.designParams) ? data.designParams : []) {
      // Values with digits must be found on the page; purely textual values are kept as-is.
      const needsNumbers = /\d/.test(dp.value ?? "");
      const page = needsNumbers
        ? locatePage(pages, dp.pageNumber, (t) => allNumbersGrounded(dp.value, t))
        : dp.pageNumber;
      if (page === null) {
        dropped++;
        continue;
      }
      const item = { ...dp, pageNumber: page };
      const key = `${item.parameter}-${item.value}-${item.pageNumber}`;
      if (!seenParams.has(key)) {
        seenParams.add(key);
        designParams.push(item);
      }
    }

    for (const ms of Array.isArray(data.missingSections) ? data.missingSections : []) {
      if (ms?.trim()) missingSectionsSet.add(ms.trim());
    }
  }

  if (dropped > 0) {
    plan.warnings.push(`Chainages/structures/parameters: ${dropped} item(s) dropped because their values were not found in the source pages.`);
  }

  if (results.length === 0) {
    throw new Error(
      `Chainage/structure extraction failed for ${fileName}: ${errors[0] || "No windows analysed"}`
    );
  }

  return {
    summary: summaries.slice(0, 2).join(" ") || `Extracted intelligence from ${fileName}.`,
    chainages,
    structures,
    designParams,
    missingSections: Array.from(missingSectionsSet),
    provider,
  };
}
