/**
 * Grounding helpers: a machine-extracted value is only kept if the numbers it
 * claims actually occur in the source text it points at. This is the first
 * line of defence against hallucinated values and wrong page citations.
 */

/** Remove thousands separators (Indian or western) so "1,00,000" === "100000". */
export function normalizeNumeric(text: string): string {
  return text.replace(/(?<=\d),(?=\d)/g, "");
}

/** All numeric tokens in a string, normalised ("1,50,000.5" -> "150000.5"). */
export function numbersIn(text: string | undefined | null): string[] {
  if (!text) return [];
  const m = normalizeNumeric(text).match(/\d+(?:\.\d+)?/g);
  return m ?? [];
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** True when `num` appears as a standalone number in `haystack`. */
export function hasNumberToken(haystack: string, num: string): boolean {
  const h = normalizeNumeric(haystack);
  const re = new RegExp(`(?<![\\d.])${escapeRe(num)}(?![\\d]|\\.\\d)`);
  if (re.test(h)) return true;
  // "25.0" in the claim vs "25" in the text (and vice-versa)
  if (num.includes(".")) {
    const trimmed = num.replace(/\.?0+$/, "");
    if (trimmed && trimmed !== num) {
      const re2 = new RegExp(`(?<![\\d.])${escapeRe(trimmed)}(?![\\d]|\\.\\d)`);
      if (re2.test(h)) return true;
    }
  } else {
    const re3 = new RegExp(`(?<![\\d.])${escapeRe(num)}\\.0+(?!\\d)`);
    if (re3.test(h)) return true;
  }
  return false;
}

/** Every number in `claim` occurs in `haystack`. A claim with no numbers is not grounded. */
export function allNumbersGrounded(claim: string | undefined | null, haystack: string): boolean {
  const nums = numbersIn(claim);
  if (nums.length === 0) return false;
  return nums.every((n) => hasNumberToken(haystack, n));
}

/** Chainage like "Km 128+450" / "128 + 450" -> {km:"128", m:"450"} */
export function parseChainageParts(raw: string | undefined | null): { km: string; m: string } | null {
  if (!raw) return null;
  const m = raw.match(/(\d{1,4})\s*\+\s*(\d{3})/);
  return m ? { km: m[1], m: m[2] } : null;
}

export function chainageInText(raw: string | undefined | null, text: string): boolean {
  const parts = parseChainageParts(raw);
  if (parts) {
    return new RegExp(`(?<!\\d)${parts.km}\\s*\\+\\s*${parts.m}(?!\\d)`).test(text);
  }
  // decimal chainage like 128.450 / 128.45
  const nums = numbersIn(raw);
  return nums.length > 0 && nums.every((n) => hasNumberToken(text, n));
}

/**
 * Find the page (within a window) where the claim is supported. The claimed
 * page wins if it checks out; otherwise the first page that does is returned
 * (corrects wrong citations); otherwise null (claim is unsupported).
 */
export function locatePage(
  pages: Map<number, string>,
  claimedPage: number | undefined,
  test: (pageText: string) => boolean
): number | null {
  if (claimedPage !== undefined) {
    const t = pages.get(claimedPage);
    if (t !== undefined && test(t)) return claimedPage;
  }
  for (const [page, text] of pages) {
    if (test(text)) return page;
  }
  return null;
}

/**
 * Validate a list of LLM observations against the JSON context that was sent
 * to the model: numbers quoted as "extracted" must exist in that context.
 * Returns kept observations and how many were dropped.
 */
export function groundObservations<
  T extends { extractedValue?: string; requiredValue?: string }
>(
  items: T[],
  contextText: string,
  opts: { requireExtracted: boolean; checkRequired: boolean }
): { kept: T[]; dropped: number } {
  const ctx = normalizeNumeric(contextText);
  const kept: T[] = [];
  let dropped = 0;
  for (const o of items) {
    const exOk = o.extractedValue
      ? numbersIn(o.extractedValue).every((n) => hasNumberToken(ctx, n))
      : !opts.requireExtracted;
    const reqOk =
      !opts.checkRequired || !o.requiredValue
        ? true
        : numbersIn(o.requiredValue).every((n) => hasNumberToken(ctx, n));
    if (exOk && reqOk) kept.push(o);
    else dropped++;
  }
  return { kept, dropped };
}
