import { generateStructuredJSON } from "@/lib/ai/llm";
import type { ExtractedDocumentData, ExtractedQuantity } from "@/lib/types";
import type { DraftObservation } from "./ircRules";

const SYSTEM_PROMPT = `You are an NHAI Quantity Surveyor & Cost Auditor.
Review the extracted BOQ items, quantities, rates, amounts, and project summaries.
Flag any:
- Arithmetic discrepancies (quantity × rate ≠ amount, or subtotals not matching total)
- Missing units, rates, or abnormally high/low unit rates for highway works
- Quantities inconsistent with project length or structure counts

Return strictly valid JSON:
{
  "observations": [
    {
      "severity": "critical" | "major" | "minor" | "advisory",
      "title": "concise quantity/cost finding",
      "description": "detailed explanation with figures",
      "sourceDoc": "exact filename",
      "sourcePage": "Page X",
      "extractedValue": "extracted quantity/cost",
      "requiredValue": "expected/verified value",
      "codeReference": "MoRTH / NHAI BOQ Standards",
      "suggestedAction": "recommended verification step"
    }
  ]
}
Only report genuine issues backed by the provided data (max 5). If no quantity data is available, return {"observations": []}.`;

/**
 * Parses Indian & standard numeric strings:
 * - "12,34,567.89" -> 1234567.89
 * - "₹ 45.20 Cr" / "45.20 Crores" -> 452000000
 * - "12.5 Lakh" / "12.5 Lacs" -> 1250000
 * - "Rs. 1,500/-" -> 1500
 */
export function parseIndianNumber(raw?: string): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /^[-–—]+$/.test(trimmed) || /^(?:tbd|n\/a|ls|nil)$/i.test(trimmed)) {
    return null;
  }

  let multiplier = 1;
  if (/\b(?:cr|crore|crores)\b/i.test(trimmed)) {
    multiplier = 1e7;
  } else if (/\b(?:lakh|lakhs|lac|lacs)\b/i.test(trimmed)) {
    multiplier = 1e5;
  } else if (/\b(?:thousand)\b|\d\s*k\b/i.test(trimmed)) {
    multiplier = 1e3;
  }

  // Strip currency symbols, commas, "/-" and non-numeric wrappers
  const cleaned = trimmed
    .replace(/[₹,]/g, "")
    .replace(/\b(?:rs\.?|inr)\b/gi, "")
    .replace(/\/-/g, "");

  const match = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const num = parseFloat(match[0]);
  if (!Number.isFinite(num)) return null;
  return num * multiplier;
}

function formatINR(value: number): string {
  return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function isGrandTotalRow(item: ExtractedQuantity): boolean {
  const text = `${item.itemCode ?? ""} ${item.description}`.toLowerCase();
  return /\b(grand\s+total|total\s+cost|total\s+amount|net\s+total|project\s+cost|abstract\s+total)\b/.test(
    text
  );
}

function isSubtotalRow(item: ExtractedQuantity): boolean {
  if (isGrandTotalRow(item)) return false;
  const text = `${item.itemCode ?? ""} ${item.description}`.toLowerCase();
  return /\b(sub[\s-]?total|carried\s+over|section\s+total)\b/.test(text);
}

function isAnySummaryRow(item: ExtractedQuantity): boolean {
  return isGrandTotalRow(item) || isSubtotalRow(item);
}

export function runDeterministicBOQChecks(
  docs: ExtractedDocumentData[]
): DraftObservation[] {
  const findings: DraftObservation[] = [];

  for (const doc of docs) {
    if (doc.quantities.length === 0) continue;

    let sectionSum = 0;
    let sectionItemCount = 0;
    let grandSum = 0;
    let grandItemCount = 0;

    const seenItems = new Map<string, { item: ExtractedQuantity; count: number }>();

    for (const item of doc.quantities) {
      const qty = parseIndianNumber(item.quantity);
      const rate = parseIndianNumber(item.rate);
      const amt = parseIndianNumber(item.amount);

      if (isSubtotalRow(item)) {
        if (amt !== null && sectionItemCount >= 2 && sectionSum > 0) {
          const diff = Math.abs(amt - sectionSum);
          const relErr = diff / Math.max(amt, sectionSum);
          if (relErr > 0.01) {
            findings.push({
              checkType: "quantity",
              severity: relErr > 0.05 ? "critical" : "major",
              title: `BOQ subtotal mismatch for "${item.description.slice(0, 50)}"`,
              description: `Subtotal row "${item.description}" in ${doc.fileName} (p.${item.pageNumber}) states ${formatINR(amt)}, but sum of preceding ${sectionItemCount} items is ${formatINR(sectionSum)} (Δ = ${formatINR(diff)}).`,
              sourceDoc: doc.fileName,
              sourcePage: `Page ${item.pageNumber}`,
              extractedValue: item.amount ?? formatINR(amt),
              requiredValue: formatINR(sectionSum),
              codeReference: "MoRTH / NHAI BOQ Arithmetic",
              suggestedAction: "Re-verify section subtotal summation in the BOQ schedule.",
            });
          }
        }
        sectionSum = 0;
        sectionItemCount = 0;
        continue;
      }

      if (isGrandTotalRow(item)) {
        if (amt !== null && grandItemCount >= 2 && grandSum > 0) {
          const diff = Math.abs(amt - grandSum);
          const relErr = diff / Math.max(amt, grandSum);
          if (relErr > 0.01) {
            findings.push({
              checkType: "quantity",
              severity: "critical",
              title: `BOQ grand total mismatch in ${doc.fileName}`,
              description: `Grand total "${item.description}" (p.${item.pageNumber}) states ${formatINR(amt)}, whereas sum of ${grandItemCount} line items is ${formatINR(grandSum)} (Δ = ${formatINR(diff)}).`,
              sourceDoc: doc.fileName,
              sourcePage: `Page ${item.pageNumber}`,
              extractedValue: item.amount ?? formatINR(amt),
              requiredValue: formatINR(grandSum),
              codeReference: "MoRTH / NHAI BOQ Grand Total",
              suggestedAction: "Audit all BOQ section totals and carry-forward figures.",
            });
          }
        }
        continue;
      }

      // Accumulate running sums for non-summary line items
      if (amt !== null && amt > 0) {
        sectionSum += amt;
        sectionItemCount++;
        grandSum += amt;
        grandItemCount++;
      }

      // 1. Line-item arithmetic: quantity * rate == amount
      if (qty !== null && rate !== null && amt !== null && qty > 0 && rate > 0 && amt > 0) {
        const expected = qty * rate;
        const diff = Math.abs(expected - amt);
        const relErr = diff / Math.max(expected, amt);
        // Ignore pure Lakh (1e5) or Crore (1e7) unit-scale differences if amount lacked suffix
        const ratio = expected / amt;
        const isUnitScale =
          Math.abs(ratio - 1e5) / 1e5 < 0.01 ||
          Math.abs(ratio - 1e7) / 1e7 < 0.01;

        if (relErr > 0.02 && !isUnitScale) {
          findings.push({
            checkType: "quantity",
            severity: relErr > 0.1 ? "critical" : "major",
            title: `BOQ arithmetic mismatch: ${item.itemCode || item.description.slice(0, 40)}`,
            description: `In ${doc.fileName} (p.${item.pageNumber}), "${item.description}" has Qty (${item.quantity}) × Rate (${item.rate}) = ${formatINR(expected)}, but Amount states ${item.amount} (${formatINR(amt)}).`,
            sourceDoc: doc.fileName,
            sourcePage: `Page ${item.pageNumber}`,
            extractedValue: item.amount ?? formatINR(amt),
            requiredValue: formatINR(expected),
            codeReference: "MoRTH / NHAI BOQ Line-Item Arithmetic",
            suggestedAction: `Correct rate, quantity, or extended amount for "${item.description.slice(0, 50)}".`,
          });
        }
      }

      // 2. Missing unit or missing qty/rate on priced item
      if (amt !== null && amt > 0 && (qty === null || rate === null)) {
        if (!/\b(ls|lump\s*sum)\b/i.test(`${item.unit ?? ""} ${item.description}`)) {
          findings.push({
            checkType: "quantity",
            severity: "minor",
            title: `Incomplete BOQ pricing fields for "${item.description.slice(0, 45)}"`,
            description: `Priced BOQ item "${item.description}" (${item.amount}) in ${doc.fileName} (p.${item.pageNumber}) is missing ${qty === null ? "quantity" : "unit rate"}.`,
            sourceDoc: doc.fileName,
            sourcePage: `Page ${item.pageNumber}`,
            extractedValue: `Qty: ${item.quantity || "missing"}, Rate: ${item.rate || "missing"}`,
            requiredValue: "Complete quantity, unit, rate, and amount",
            codeReference: "NHAI BOQ Completeness",
            suggestedAction: "Provide itemized quantity and unit rate (or mark explicitly as Lump Sum).",
          });
        }
      }

      // 3. Duplicate BOQ line items
      if (!isAnySummaryRow(item)) {
        const normDesc = item.description.toLowerCase().replace(/\s+/g, " ").trim();
        const normCode = (item.itemCode ?? "").toLowerCase().trim();
        const normUnit = (item.unit ?? "").toLowerCase().trim();
        if (normDesc.length > 10) {
          const dupKey = normCode
            ? `code:${normCode}::${normDesc}`
            : `desc:${normDesc}::${normUnit}`;
          const prev = seenItems.get(dupKey);
          if (prev) {
            prev.count++;
            if (prev.count === 2) {
              findings.push({
                checkType: "quantity",
                severity: "major",
                title: `Duplicate BOQ item: ${item.itemCode || item.description.slice(0, 45)}`,
                description: `"${item.description}" appears multiple times in ${doc.fileName} (p.${prev.item.pageNumber} and p.${item.pageNumber}), risking double-counting in cost estimates.`,
                sourceDoc: doc.fileName,
                sourcePage: `Page ${item.pageNumber}`,
                extractedValue: `${item.amount || item.quantity || "Duplicate entry"} (p.${item.pageNumber})`,
                requiredValue: `Single consolidated BOQ entry (first on p.${prev.item.pageNumber})`,
                codeReference: "NHAI BOQ Deduplication",
                suggestedAction: "Verify whether duplicate entries are distinct sub-schedules or accidental double-counting.",
              });
            }
          } else {
            seenItems.set(dupKey, { item, count: 1 });
          }
        }
      }
    }
  }

  return findings;
}

export async function runQuantityValidator(
  docs: ExtractedDocumentData[]
): Promise<DraftObservation[]> {
  const docsWithQty = docs.filter((d) => d.quantities.length > 0);
  if (docsWithQty.length === 0) return [];

  const deterministic = runDeterministicBOQChecks(docsWithQty);

  const context = docsWithQty.map((d) => ({
    fileName: d.fileName,
    category: d.category,
    quantities: d.quantities.slice(0, 25),
    structuresCount: d.structures.length,
    chainages: d.chainages.slice(0, 5),
  }));

  try {
    const { data } = await generateStructuredJSON<{
      observations?: Array<Omit<DraftObservation, "checkType">>;
    }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: JSON.stringify(context).slice(0, 20000),
    });

    const aiObs: DraftObservation[] = Array.isArray(data.observations)
      ? data.observations
          .filter((o) => o.title && o.description)
          .map((o) => ({
            ...o,
            checkType: "quantity" as const,
            sourceDoc: o.sourceDoc || docsWithQty[0].fileName,
          }))
      : [];

    return [...deterministic, ...aiObs];
  } catch {
    return deterministic;
  }
}
