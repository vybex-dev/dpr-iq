import { extractBudgetMs, extractConcurrency, extractMaxWindows, extractWindowChars } from "@/lib/ai/config";
import { batchChunksByCharLimit, runWithConcurrency, type InputChunk } from "./chunking";

/** Shared by the three extractors so a document is windowed, budgeted and reported once. */
export interface ExtractionPlan {
  batches: InputChunk[][];
  deadline: number;
  warnings: string[];
  /** % of distinct pages that fall in a window we actually send. */
  coveragePct: number;
  totalWindows: number;
}

export function planExtraction(chunks: InputChunk[]): ExtractionPlan {
  const all = batchChunksByCharLimit(chunks, extractWindowChars());
  const max = extractMaxWindows();
  const warnings: string[] = [];
  let batches = all;

  const pageSet = (bs: InputChunk[][]) => new Set(bs.flat().map((c) => c.pageNumber));
  const totalPages = pageSet(all).size || 1;

  if (all.length > max) {
    // Evenly spaced windows so the whole document is sampled, not just its first pages.
    batches = Array.from({ length: max }, (_, i) =>
      all[Math.min(all.length - 1, Math.round((i * (all.length - 1)) / Math.max(1, max - 1)))]
    );
    batches = Array.from(new Set(batches));
    warnings.push(
      `Large document: analysed ${batches.length} of ${all.length} text windows (set EXTRACT_MAX_WINDOWS to raise the limit).`
    );
  }

  const coveragePct = Math.round((pageSet(batches).size / totalPages) * 100);
  return {
    batches,
    deadline: Date.now() + extractBudgetMs(),
    warnings,
    coveragePct,
    totalWindows: all.length,
  };
}

export function pageMap(batch: InputChunk[]): Map<number, string> {
  const m = new Map<number, string>();
  for (const c of batch) m.set(c.pageNumber, (m.get(c.pageNumber) ?? "") + "\n" + c.text);
  return m;
}

export function windowText(batch: InputChunk[], limit: number): string {
  return batch.map((c) => `[Page ${c.pageNumber}]\n${c.text}`).join("\n\n---\n\n").slice(0, limit);
}

/** Runs the worker over windows within the plan's deadline; late windows are skipped, not failed. */
export async function runPlanned<R>(
  plan: ExtractionPlan,
  label: string,
  worker: (batch: InputChunk[]) => Promise<R>
): Promise<{
  results: Array<{ batch: InputChunk[]; value: R }>;
  errors: string[];
  skipped: number;
}> {
  let skipped = 0;
  const settled = await runWithConcurrency(plan.batches, extractConcurrency(), async (batch) => {
    if (Date.now() > plan.deadline) {
      skipped++;
      throw new Error("__skipped__");
    }
    return worker(batch);
  });

  const results: Array<{ batch: InputChunk[]; value: R }> = [];
  const errors: string[] = [];
  settled.forEach((s, i) => {
    if (s.status === "fulfilled") results.push({ batch: plan.batches[i], value: s.value });
    else if ((s.reason as Error)?.message !== "__skipped__") {
      errors.push(s.reason instanceof Error ? s.reason.message : String(s.reason));
    }
  });
  if (skipped > 0) {
    plan.warnings.push(`${label}: ${skipped} window(s) skipped because the time budget was exhausted.`);
  }
  if (errors.length > 0 && results.length > 0) {
    plan.warnings.push(`${label}: ${errors.length} of ${plan.batches.length} window(s) failed (${errors[0].slice(0, 100)}).`);
  }
  return { results, errors, skipped };
}
