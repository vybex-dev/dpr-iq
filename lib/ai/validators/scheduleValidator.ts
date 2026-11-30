import { generateStructuredJSON } from "@/lib/ai/llm";
import { groundObservations } from "@/lib/ai/grounding";
import { formatChainageKm, parseChainageKm } from "@/lib/map/kmzParser";
import type { ExtractedDocumentData, ExtractedStructure } from "@/lib/types";
import type { DraftObservation } from "./ircRules";

const SYSTEM_PROMPT = `You are an NHAI Contract & Technical Schedule Auditor.
Cross-validate Schedule A (Site/ROW/Existing Structures), Schedule B (Scope of Work), Schedule C (Project Facilities), Schedule D (Specifications & Standards), BOQ, and the Main DPR Report.
Look for mismatches in:
- Total project length or start/end chainages across documents
- Number or chainage of Major Bridges, Minor Bridges, Culverts, ROBs, VUPs between Schedule A, Schedule B, and DPR
- Conflicting carriageway widths, ROW widths, or service road lengths
- Facilities in Schedule C missing from BOQ/Schedule B

Return strictly valid JSON:
{
  "observations": [
    {
      "severity": "critical" | "major" | "minor" | "advisory",
      "title": "concise mismatch title",
      "description": "explain the exact discrepancy between the two documents",
      "sourceDoc": "primary filename vs compared filename",
      "sourcePage": "Page X",
      "extractedValue": "value in Doc 1",
      "requiredValue": "value in Doc 2",
      "codeReference": "EPC / NHAI Schedule Consistency",
      "suggestedAction": "how to reconcile the schedules"
    }
  ]
}
Report only genuine cross-document discrepancies (max 6). Quote values exactly as they appear in the data; never invent numbers. Schedule A lists EXISTING structures and Schedule B the PROPOSED works, so differing counts between them are not by themselves discrepancies. If nothing is wrong return {"observations": []}.`;

interface NormalizedStructure {
  docName: string;
  category: ExtractedDocumentData["category"];
  raw: ExtractedStructure;
  km: number;
  normType: string;
  totalSpanM: number | null;
  widthM: number | null;
}

function normalizeStructureType(raw: string): string {
  const s = raw.toLowerCase().trim();
  if (s.includes("major bridge") || s.includes("mjb")) return "major bridge";
  if (s.includes("minor bridge") || s.includes("mnb")) return "minor bridge";
  if (s.includes("bridge")) return "bridge";
  if (s.includes("box culvert")) return "box culvert";
  if (s.includes("pipe culvert") || s.includes("hpc")) return "pipe culvert";
  if (s.includes("slab culvert")) return "slab culvert";
  if (s.includes("culvert")) return "culvert";
  if (s.includes("rob")) return "rob";
  if (s.includes("rub")) return "rub";
  if (s.includes("lvup")) return "lvup";
  if (s.includes("vup")) return "vup";
  if (s.includes("pup") || s.includes("cup")) return "pup";
  if (s.includes("flyover")) return "flyover";
  if (s.includes("underpass")) return "underpass";
  if (s.includes("retaining")) return "retaining wall";
  return s;
}

function typesCompatible(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.includes("bridge") && b.includes("bridge")) {
    // Allow generic "bridge" to match "major bridge" / "minor bridge", but not major vs minor
    return a === "bridge" || b === "bridge";
  }
  if (a.includes("culvert") && b.includes("culvert")) {
    return a === "culvert" || b === "culvert";
  }
  return false;
}

function isMajorStructureType(normType: string): boolean {
  return (
    normType.includes("bridge") ||
    normType === "rob" ||
    normType === "vup" ||
    normType === "flyover"
  );
}

function parseSpanLengthMeters(raw?: string): number | null {
  if (!raw) return null;
  const multMatch = raw.match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)?/i);
  if (multMatch) {
    const count = parseFloat(multMatch[1]);
    const each = parseFloat(multMatch[2]);
    const unit = (multMatch[3] ?? "m").toLowerCase();
    const factor = unit === "mm" ? 0.001 : unit === "cm" ? 0.01 : 1;
    return Number((count * each * factor).toFixed(2));
  }
  const singleMatch = raw.match(/(\d+(?:\.\d+)?)\s*(mm|cm|m)?/i);
  if (!singleMatch) return null;
  const val = parseFloat(singleMatch[1]);
  const unit = (singleMatch[2] ?? "m").toLowerCase();
  const factor = unit === "mm" ? 0.001 : unit === "cm" ? 0.01 : 1;
  return Number((val * factor).toFixed(2));
}

function normalizeSpanText(raw?: string): string {
  return (raw ?? "")
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/×/g, "x");
}

function computeDocLengthKm(doc: ExtractedDocumentData): number | null {
  const ranges: Array<{ start: number; end: number; len: number }> = [];
  for (const ch of doc.chainages) {
    const s = parseChainageKm(ch.startKm);
    const e = parseChainageKm(ch.endKm);
    if (s !== null && e !== null && e > s) {
      ranges.push({ start: s, end: e, len: ch.lengthKm ?? e - s });
    } else if (typeof ch.lengthKm === "number" && ch.lengthKm > 0) {
      ranges.push({ start: 0, end: ch.lengthKm, len: ch.lengthKm });
    }
  }
  if (ranges.length === 0) return null;

  // Merge overlapping/contiguous ranges if they have real chainages
  const realRanges = ranges.filter((r) => r.start > 0 || r.end !== r.len);
  if (realRanges.length > 0) {
    const sorted = [...realRanges].sort((a, b) => a.start - b.start);
    let total = 0;
    let curStart = sorted[0].start;
    let curEnd = sorted[0].end;
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].start <= curEnd + 0.05) {
        curEnd = Math.max(curEnd, sorted[i].end);
      } else {
        total += curEnd - curStart;
        curStart = sorted[i].start;
        curEnd = sorted[i].end;
      }
    }
    total += curEnd - curStart;
    return Number(total.toFixed(3));
  }

  return Number(ranges.reduce((acc, r) => acc + r.len, 0).toFixed(3));
}

function isFullyAnalysed(doc: ExtractedDocumentData): boolean {
  return (doc.coveragePct ?? 100) >= 100 && !(doc.extractionWarnings && doc.extractionWarnings.length > 0);
}

/** Group "present here, absent there" structures into at most one finding per document pair. */
function pushUnmatched(
  out: DraftObservation[],
  items: NormalizedStructure[],
  from: ExtractedDocumentData,
  other: ExtractedDocumentData
) {
  if (items.length === 0) return;
  const hasMajor = items.some((i) => isMajorStructureType(i.normType));
  const severity: DraftObservation["severity"] = hasMajor ? "major" : "minor";
  const label = (i: NormalizedStructure) => `${i.raw.type} Km ${formatChainageKm(i.km)}`;

  if (items.length <= 3) {
    for (const it of items) {
      out.push({
        checkType: "schedule",
        severity: isMajorStructureType(it.normType) ? "major" : "minor",
        title: `${it.raw.type} at Km ${formatChainageKm(it.km)} has no counterpart in ${other.fileName}`,
        description: `${it.raw.type} at Km ${formatChainageKm(it.km)} (${it.raw.spanArrangement || "unspecified span"}) is listed in ${from.fileName} (p.${it.raw.pageNumber}) but no entry within 250 m was found in ${other.fileName}. Existing and proposed schedules legitimately differ, so confirm whether it is retained, relocated or omitted.`,
        sourceDoc: `${from.fileName} vs ${other.fileName}`,
        sourcePage: `Page ${it.raw.pageNumber}`,
        extractedValue: it.raw.chainage,
        requiredValue: `No matching entry in ${other.fileName}`,
        evidenceQuote: it.raw.chainage,
        codeReference: "NHAI EPC Schedule Completeness",
        suggestedAction: `Confirm the status of ${label(it)} in ${other.fileName}.`,
        evidenceKind: "source",
        origin: "rule",
      });
    }
    return;
  }
  const first = items[0];
  out.push({
    checkType: "schedule",
    severity,
    title: `${items.length} structures in ${from.fileName} have no counterpart in ${other.fileName}`,
    description: `${items.length} entries (e.g. ${items
      .slice(0, 5)
      .map(label)
      .join(", ")}) appear in ${from.fileName} but not in ${other.fileName}. Existing and proposed schedules legitimately differ, so review whether the difference is intended.`,
    sourceDoc: `${from.fileName} vs ${other.fileName}`,
    sourcePage: `Page ${first.raw.pageNumber}`,
    extractedValue: first.raw.chainage,
    requiredValue: `No matching entries in ${other.fileName}`,
    evidenceQuote: first.raw.chainage,
    codeReference: "NHAI EPC Schedule Completeness",
    suggestedAction: `Reconcile the structure inventories of ${from.fileName} and ${other.fileName}.`,
    evidenceKind: "source",
    origin: "rule",
  });
}

export function runDeterministicScheduleChecks(
  docs: ExtractedDocumentData[]
): DraftObservation[] {
  const findings: DraftObservation[] = [];

  // 1. Intra-document chainage gaps and overlaps
  for (const doc of docs) {
    const spans = doc.chainages
      .map((ch) => ({
        raw: ch,
        start: parseChainageKm(ch.startKm),
        end: parseChainageKm(ch.endKm),
      }))
      .filter(
        (s): s is { raw: (typeof doc.chainages)[number]; start: number; end: number } =>
          s.start !== null && s.end !== null && s.end > s.start
      )
      .sort((a, b) => a.start - b.start);

    for (let i = 1; i < spans.length; i++) {
      const prev = spans[i - 1];
      const curr = spans[i];
      const deltaKm = curr.start - prev.end;

      if (deltaKm > 0.05) {
        findings.push({
          checkType: "schedule",
          severity: deltaKm > 0.5 ? "critical" : "major",
          title: `Chainage gap between Km ${formatChainageKm(prev.end)} and Km ${formatChainageKm(curr.start)}`,
          description: `${doc.fileName} has an uncovered chainage gap of ${deltaKm.toFixed(
            3
          )} km between ${prev.raw.endKm} (p.${prev.raw.pageNumber}) and ${curr.raw.startKm} (p.${curr.raw.pageNumber}).`,
          sourceDoc: doc.fileName,
          sourcePage: `Page ${curr.raw.pageNumber}`,
          extractedValue: `Gap: Km ${formatChainageKm(prev.end)} → Km ${formatChainageKm(curr.start)}`,
          requiredValue: "Continuous chainage coverage without gaps",
          codeReference: "NHAI DPR Chainage Continuity",
          suggestedAction: `Verify whether Km ${formatChainageKm(prev.end)}–${formatChainageKm(curr.start)} is a bypass/realignment or missing stretch.`,
          evidenceKind: "derived",
          origin: "rule",
        });
      } else if (deltaKm < -0.05) {
        const overlapKm = Math.abs(deltaKm);
        findings.push({
          checkType: "schedule",
          severity: "major",
          title: `Chainage overlap between Km ${formatChainageKm(curr.start)} and Km ${formatChainageKm(prev.end)}`,
          description: `${doc.fileName} has overlapping chainage stretches by ${overlapKm.toFixed(
            3
          )} km (${prev.raw.startKm}–${prev.raw.endKm} overlaps ${curr.raw.startKm}–${curr.raw.endKm}).`,
          sourceDoc: doc.fileName,
          sourcePage: `Page ${curr.raw.pageNumber}`,
          extractedValue: `Overlap: ${overlapKm.toFixed(3)} km`,
          requiredValue: "Non-overlapping chainage stretches",
          codeReference: "NHAI DPR Chainage Continuity",
          suggestedAction: "Reconcile stretch boundaries to eliminate double-counting of length.",
          evidenceKind: "derived",
          origin: "rule",
        });
      }
    }
  }

  // 2. Cross-document project length total comparison
  const docLengths = docs
    .map((d) => ({ doc: d, lengthKm: computeDocLengthKm(d) }))
    .filter((x): x is { doc: ExtractedDocumentData; lengthKm: number } => x.lengthKm !== null && x.lengthKm > 0);

  if (docLengths.length >= 2) {
    const minLen = Math.min(...docLengths.map((x) => x.lengthKm));
    const maxLen = Math.max(...docLengths.map((x) => x.lengthKm));
    if (maxLen - minLen > 0.5) {
      const low = docLengths.find((x) => x.lengthKm === minLen)!;
      const high = docLengths.find((x) => x.lengthKm === maxLen)!;
      findings.push({
        checkType: "schedule",
        severity: maxLen - minLen > 2.0 ? "critical" : "major",
        title: "Total project length mismatch across documents",
        description: `Normalized chainage length totals ${high.lengthKm.toFixed(
          3
        )} km in ${high.doc.fileName} vs ${low.lengthKm.toFixed(
          3
        )} km in ${low.doc.fileName} (Δ = ${(maxLen - minLen).toFixed(3)} km).`,
        sourceDoc: `${high.doc.fileName} vs ${low.doc.fileName}`,
        extractedValue: `${low.lengthKm.toFixed(3)} km (${low.doc.fileName})`,
        requiredValue: `${high.lengthKm.toFixed(3)} km (${high.doc.fileName})`,
        codeReference: "NHAI EPC Schedule A ↔ Schedule B ↔ DPR",
        suggestedAction:
          "Reconcile start/end chainages and bypass/realignment deductions across Schedules and Main DPR.",
        evidenceKind: "derived",
        origin: "rule",
      });
    }
  }

  // 3. Cross-document normalized chainage structure matching
  const docsWithStructures = docs
    .map((d) => ({
      doc: d,
      items: d.structures
        .map((st): NormalizedStructure | null => {
          const km = parseChainageKm(st.chainage);
          if (km === null) return null;
          return {
            docName: d.fileName,
            category: d.category,
            raw: st,
            km,
            normType: normalizeStructureType(st.type),
            totalSpanM: parseSpanLengthMeters(st.spanArrangement),
            widthM: parseSpanLengthMeters(st.width),
          };
        })
        .filter((x): x is NormalizedStructure => x !== null),
    }))
    .filter((d) => d.items.length > 0);

  for (let i = 0; i < docsWithStructures.length; i++) {
    for (let j = i + 1; j < docsWithStructures.length; j++) {
      const A = docsWithStructures[i];
      const B = docsWithStructures[j];
      const matchedB = new Set<number>();
      const unmatchedA: NormalizedStructure[] = [];

      for (const sA of A.items) {
        // Exact match within 50m (0.05 km)
        let bestIdx = -1;
        let bestDist = Infinity;
        for (let k = 0; k < B.items.length; k++) {
          if (matchedB.has(k)) continue;
          const sB = B.items[k];
          if (!typesCompatible(sA.normType, sB.normType)) continue;
          const dist = Math.abs(sA.km - sB.km);
          if (dist <= 0.05 && dist < bestDist) {
            bestDist = dist;
            bestIdx = k;
          }
        }

        if (bestIdx !== -1) {
          matchedB.add(bestIdx);
          const sB = B.items[bestIdx];

          // Check span mismatch
          const spanDiff =
            sA.totalSpanM !== null && sB.totalSpanM !== null
              ? Math.abs(sA.totalSpanM - sB.totalSpanM)
              : 0;
          const spanTextDiff =
            sA.raw.spanArrangement &&
            sB.raw.spanArrangement &&
            normalizeSpanText(sA.raw.spanArrangement) !==
              normalizeSpanText(sB.raw.spanArrangement);

          if (spanDiff > 0.5 || (spanTextDiff && spanDiff > 0)) {
            findings.push({
              checkType: "schedule",
              severity: isMajorStructureType(sA.normType) ? "critical" : "major",
              title: `Span mismatch for ${sA.raw.type} at Km ${formatChainageKm(sA.km)}`,
              description: `${A.doc.fileName} specifies span "${sA.raw.spanArrangement}" while ${B.doc.fileName} specifies "${sB.raw.spanArrangement}" at Km ${formatChainageKm(sA.km)}.`,
              sourceDoc: `${A.doc.fileName} vs ${B.doc.fileName}`,
              sourcePage: `Page ${sA.raw.pageNumber}`,
              extractedValue: sA.raw.spanArrangement ?? "",
              requiredValue: sB.raw.spanArrangement ?? "",
              codeReference: "NHAI Schedule Structure Inventory",
              suggestedAction: `Confirm approved GAD span arrangement at Km ${formatChainageKm(sA.km)} across both documents.`,
              evidenceKind: "source",
              origin: "rule",
            });
          }

          // Check width mismatch
          if (
            sA.widthM !== null &&
            sB.widthM !== null &&
            Math.abs(sA.widthM - sB.widthM) > 0.2
          ) {
            findings.push({
              checkType: "schedule",
              severity: isMajorStructureType(sA.normType) ? "critical" : "major",
              title: `Width mismatch for ${sA.raw.type} at Km ${formatChainageKm(sA.km)}`,
              description: `${A.doc.fileName} specifies width ${sA.raw.width} while ${B.doc.fileName} specifies ${sB.raw.width} at Km ${formatChainageKm(sA.km)}.`,
              sourceDoc: `${A.doc.fileName} vs ${B.doc.fileName}`,
              sourcePage: `Page ${sA.raw.pageNumber}`,
              extractedValue: sA.raw.width ?? "",
              requiredValue: sB.raw.width ?? "",
              codeReference: "IRC:5-2015 / Schedule B Structure Width",
              suggestedAction: `Align deck/clear width for ${sA.raw.type} at Km ${formatChainageKm(sA.km)}.`,
              evidenceKind: "source",
              origin: "rule",
            });
          }
          continue;
        }

        // Check for chainage shift within 250m (0.25 km)
        let shiftIdx = -1;
        let shiftDist = Infinity;
        for (let k = 0; k < B.items.length; k++) {
          if (matchedB.has(k)) continue;
          const sB = B.items[k];
          if (!typesCompatible(sA.normType, sB.normType)) continue;
          const dist = Math.abs(sA.km - sB.km);
          if (dist > 0.05 && dist <= 0.25 && dist < shiftDist) {
            shiftDist = dist;
            shiftIdx = k;
          }
        }

        if (shiftIdx !== -1) {
          matchedB.add(shiftIdx);
          const sB = B.items[shiftIdx];
          findings.push({
            checkType: "schedule",
            severity: "major",
            title: `Chainage shift for ${sA.raw.type} (${formatChainageKm(sA.km)} vs ${formatChainageKm(sB.km)})`,
            description: `${sA.raw.type} is listed at Km ${formatChainageKm(sA.km)} in ${A.doc.fileName} (p.${sA.raw.pageNumber}) but shifted by ${Math.round(shiftDist * 1000)} m to Km ${formatChainageKm(sB.km)} in ${B.doc.fileName} (p.${sB.raw.pageNumber}).`,
            sourceDoc: `${A.doc.fileName} vs ${B.doc.fileName}`,
            sourcePage: `Page ${sA.raw.pageNumber}`,
            extractedValue: `Km ${formatChainageKm(sA.km)}`,
            requiredValue: `Km ${formatChainageKm(sB.km)}`,
            evidenceQuote: sA.raw.chainage,
            codeReference: "NHAI Schedule Chainage Alignment",
            suggestedAction: "Reconcile exact structure chainage with Plan & Profile / KMZ alignment.",
            evidenceKind: "source",
            origin: "rule",
          });
        } else {
          unmatchedA.push(sA);
        }
      }

      const unmatchedB = B.items.filter((_, k) => !matchedB.has(k));
      // A structure absent from the other document is only a *finding* when both documents were
      // analysed completely and are comparable inventories; schedules list different things
      // (existing vs proposed), so these are review prompts, grouped per document pair.
      const reliable = isFullyAnalysed(A.doc) && isFullyAnalysed(B.doc);
      if (reliable) {
        pushUnmatched(findings, unmatchedA, A.doc, B.doc);
        pushUnmatched(findings, unmatchedB, B.doc, A.doc);
      }
    }
  }

  return findings;
}

export async function runScheduleValidator(
  docs: ExtractedDocumentData[]
): Promise<DraftObservation[]> {
  if (docs.length < 2) {
    const intra = runDeterministicScheduleChecks(docs);
    return [
      ...intra,
      {
        checkType: "schedule",
        severity: "advisory",
        title: "Cross-document schedule comparison limited",
        description: `Only ${docs.length} extracted document available. Upload at least two documents (e.g., Schedule A, Schedule B, DPR Report) to run full cross-schedule reconciliation.`,
        sourceDoc: docs[0]?.fileName ?? "Project Workspace",
        suggestedAction:
          "Upload Schedule A, B, C, D and the Main DPR Report and run AI Extraction.",
        evidenceKind: "derived",
        origin: "rule",
      },
    ];
  }

  const deterministic = runDeterministicScheduleChecks(docs);

  const compactContext: Array<Record<string, unknown>> = [];
  let used = 0;
  for (const d of docs.slice(0, 8)) {
    const entry = {
      fileName: d.fileName,
      category: d.category,
      summary: d.summary,
      chainages: d.chainages.slice(0, 12),
      structures: d.structures.slice(0, 15),
      designParams: d.designParams.slice(0, 10),
    };
    const len = JSON.stringify(entry).length;
    if (used + len > 24000 && compactContext.length > 0) break;
    compactContext.push(entry);
    used += len;
  }
  const contextText = JSON.stringify(compactContext);

  try {
    const { data } = await generateStructuredJSON<{
      observations?: Array<Omit<DraftObservation, "checkType">>;
    }>({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: contextText,
    });

    const known = new Set(docs.map((d) => d.fileName));
    const candidates: DraftObservation[] = Array.isArray(data.observations)
      ? data.observations
          .filter(
            (o) =>
              o.title &&
              o.description &&
              o.sourceDoc &&
              o.sourceDoc.split(/\s+vs\s+/i).every((n) => known.has(n.trim()))
          )
          .map((o) => ({
            ...o,
            severity: o.severity === "critical" ? ("major" as const) : o.severity,
            checkType: "schedule" as const,
            evidenceKind: "source" as const,
            origin: "llm" as const,
          }))
      : [];

    const { kept } = groundObservations(candidates, contextText, {
      requireExtracted: true,
      checkRequired: true,
    });

    return [...deterministic, ...kept];
  } catch {
    return deterministic;
  }
}
