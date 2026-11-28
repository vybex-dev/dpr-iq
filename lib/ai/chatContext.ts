import type {
  ExtractedDocumentData,
  Observation,
  Project,
  ProjectDocument,
} from "@/lib/types";

export interface ProjectRAGPayload {
  project: Project | null;
  documents: ProjectDocument[];
  extractedData: ExtractedDocumentData[];
  observations: Observation[];
}

const SEVERITY_ORDER: Record<Observation["severity"], number> = {
  critical: 0,
  major: 1,
  minor: 2,
  advisory: 3,
};

/**
 * Sorts observations consistently so "Observation #3" in the chat matches
 * a deterministic severity-first order.
 */
export function sortObservationsForRAG(observations: Observation[]): Observation[] {
  return [...observations].sort((a, b) => {
    const diff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (diff !== 0) return diff;
    return a.title.localeCompare(b.title);
  });
}

/**
 * Serializes the active project's extracted data and validation observations
 * into a structured, citation-ready context block for Gemini/Groq RAG.
 */
export function buildProjectRAGContext(payload: ProjectRAGPayload): string {
  const { project, documents, extractedData, observations } = payload;
  const lines: string[] = [];

  if (project) {
    lines.push(
      `=== PROJECT OVERVIEW ===`,
      `Project Name: ${project.name}`,
      `Highway Code: ${project.highwayCode}`,
      `Status: ${project.status}`,
      `Consistency Score: ${project.consistencyScore}%`,
      `Document Count: ${documents.length}`,
      `Observation Count: ${observations.length}`
    );
    if (project.description) {
      lines.push(`Description: ${project.description}`);
    }
    lines.push("");
  }

  lines.push(`=== UPLOADED DOCUMENTS (${documents.length}) ===`);
  if (documents.length === 0) {
    lines.push("No documents uploaded yet.");
  } else {
    for (const doc of documents) {
      lines.push(
        `- ${doc.fileName} | category=${doc.category} | status=${doc.status} | pages=${doc.pageCount ?? "N/A"}`
      );
    }
  }
  lines.push("");

  const sortedObs = sortObservationsForRAG(observations);
  lines.push(`=== VALIDATION OBSERVATIONS (${sortedObs.length}) ===`);
  if (sortedObs.length === 0) {
    lines.push("No validation observations recorded yet.");
  } else {
    sortedObs.forEach((obs, idx) => {
      const num = idx + 1;
      const pagePart = obs.sourcePage ? `p.${obs.sourcePage}` : "page N/A";
      lines.push(
        `Observation #${num} [${obs.severity.toUpperCase()} | ${obs.checkType} | status=${obs.status}]`,
        `  Title: ${obs.title}`,
        `  Source: ${obs.sourceDoc} (${pagePart})${obs.sourceTable ? `, Table: ${obs.sourceTable}` : ""}${obs.sourceClause ? `, Clause: ${obs.sourceClause}` : ""}`,
        `  Description: ${obs.description}`
      );
      if (obs.extractedValue || obs.requiredValue) {
        lines.push(
          `  Values: Extracted="${obs.extractedValue ?? "N/A"}" vs Required="${obs.requiredValue ?? "N/A"}"`
        );
      }
      if (obs.codeReference) {
        lines.push(`  Code Reference: ${obs.codeReference}`);
      }
      if (obs.suggestedAction) {
        lines.push(`  Suggested Action: ${obs.suggestedAction}`);
      }
    });
  }
  lines.push("");

  lines.push(`=== EXTRACTED DOCUMENT DATA (${extractedData.length}) ===`);
  if (extractedData.length === 0) {
    lines.push("No AI-extracted document intelligence available yet.");
  } else {
    for (const ext of extractedData) {
      lines.push(`--- Document: ${ext.fileName} (category: ${ext.category}) ---`);
      if (ext.summary) {
        lines.push(`Summary: ${ext.summary}`);
      }

      if (ext.chainages.length > 0) {
        lines.push(`Chainages (${ext.chainages.length}):`);
        for (const c of ext.chainages.slice(0, 25)) {
          lines.push(
            `  - Km ${c.startKm}${c.endKm ? ` to Km ${c.endKm}` : ""}${c.lengthKm != null ? ` (${c.lengthKm} km)` : ""}: ${c.description}${c.section ? ` [${c.section}]` : ""} [Doc: ${ext.fileName}, p.${c.pageNumber}]`
          );
        }
      }

      if (ext.structures.length > 0) {
        lines.push(`Structures (${ext.structures.length}):`);
        for (const s of ext.structures.slice(0, 25)) {
          lines.push(
            `  - ${s.type} at ${s.chainage}${s.spanArrangement ? `, span: ${s.spanArrangement}` : ""}${s.width ? `, width: ${s.width}` : ""}${s.proposedWork ? `, work: ${s.proposedWork}` : ""} [Doc: ${ext.fileName}, p.${s.pageNumber}]`
          );
        }
      }

      if (ext.designParams.length > 0) {
        lines.push(`IRC Design Parameters (${ext.designParams.length}):`);
        for (const dp of ext.designParams.slice(0, 30)) {
          lines.push(
            `  - ${dp.parameter}: ${dp.value}${dp.unit ? ` ${dp.unit}` : ""}${dp.ircReference ? ` (${dp.ircReference})` : ""}${dp.chainageRange ? ` @ ${dp.chainageRange}` : ""} [Doc: ${ext.fileName}, p.${dp.pageNumber}]`
          );
        }
      }

      if (ext.quantities.length > 0) {
        lines.push(`Quantities & Cost Items (${ext.quantities.length}):`);
        for (const q of ext.quantities.slice(0, 20)) {
          lines.push(
            `  - ${q.itemCode ? `[${q.itemCode}] ` : ""}${q.description}: qty=${q.quantity ?? "N/A"} ${q.unit ?? ""}, rate=${q.rate ?? "N/A"}, amount=${q.amount ?? "N/A"} [Doc: ${ext.fileName}, p.${q.pageNumber}]`
          );
        }
      }

      if (ext.tables.length > 0) {
        lines.push(`Extracted Tables (${ext.tables.length}):`);
        for (const t of ext.tables.slice(0, 8)) {
          lines.push(
            `  - Table "${t.title ?? "Untitled"}" (p.${t.pageNumber}): headers=[${t.headers.join(", ")}]`
          );
          for (const row of t.rows.slice(0, 5)) {
            lines.push(`    Row: ${row.join(" | ")}`);
          }
        }
      }

      if (ext.missingSections.length > 0) {
        lines.push(`Missing/TBD Sections: ${ext.missingSections.join("; ")}`);
      }
      lines.push("");
    }
  }

  return lines.join("\n");
}

/**
 * Extracts inline document/page citations like `[Doc: File.pdf, p.12]` or
 * `[Obs #3: File.pdf, p.4]` from an assistant response.
 */
export function extractCitations(text: string): string[] {
  const matches = text.match(/\[(?:Doc|Obs\s*#?\d+):[^\]]+\]/gi) ?? [];
  return Array.from(new Set(matches.map((m) => m.slice(1, -1).trim())));
}

/**
 * Deterministic fallback when both Gemini & Groq keys are absent or unreachable.
 */
export function generateDeterministicChatReply(
  question: string,
  payload: ProjectRAGPayload
): string {
  const q = question.toLowerCase();
  const sortedObs = sortObservationsForRAG(payload.observations);
  const projectLabel = payload.project
    ? `${payload.project.name} (${payload.project.highwayCode})`
    : "the selected project";

  // 1. Specific observation number query ("Explain observation #3")
  const obsMatch = q.match(/observation\s*#?(\d+)|obs\s*#?(\d+)/i);
  if (obsMatch) {
    const num = Number(obsMatch[1] ?? obsMatch[2]);
    const obs = sortedObs[num - 1];
    if (obs) {
      const page = obs.sourcePage ? `p.${obs.sourcePage}` : "p.1";
      return [
        `**Observation #${num}: ${obs.title}** (${obs.severity.toUpperCase()} · ${obs.checkType})`,
        ``,
        `${obs.description} [Obs #${num}: ${obs.sourceDoc}, ${page}]`,
        obs.extractedValue || obs.requiredValue
          ? `\n- **Extracted vs Required:** \`${obs.extractedValue ?? "N/A"}\` vs \`${obs.requiredValue ?? "N/A"}\` [Doc: ${obs.sourceDoc}, ${page}]`
          : "",
        obs.codeReference ? `- **Code Reference:** ${obs.codeReference}` : "",
        obs.suggestedAction ? `- **Suggested Action:** ${obs.suggestedAction}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
    return `Observation #${num} was not found in ${projectLabel}. There are currently ${sortedObs.length} recorded observations.`;
  }

  // 2. Critical IRC violations query
  if (q.includes("critical") || q.includes("irc") || q.includes("violation")) {
    const criticals = sortedObs.filter((o) => o.severity === "critical");
    if (criticals.length === 0) {
      return `There are no **critical** IRC violations currently recorded for ${projectLabel}.`;
    }
    const items = criticals.slice(0, 6).map((obs) => {
      const idx = sortedObs.indexOf(obs) + 1;
      const page = obs.sourcePage ? `p.${obs.sourcePage}` : "p.1";
      return `- **#${idx} ${obs.title}** — ${obs.description}${obs.codeReference ? ` (${obs.codeReference})` : ""} [Obs #${idx}: ${obs.sourceDoc}, ${page}]`;
    });
    return `Found **${criticals.length} critical issue(s)** in ${projectLabel}:\n\n${items.join("\n")}`;
  }

  // 3. Chainage discrepancies query
  if (q.includes("chainage") || q.includes("discrepanc")) {
    const chainageObs = sortedObs.filter(
      (o) =>
        o.title.toLowerCase().includes("chainage") ||
        o.description.toLowerCase().includes("chainage") ||
        o.checkType === "schedule"
    );
    const chainageEntries = payload.extractedData.flatMap((ext) =>
      ext.chainages.slice(0, 4).map(
        (c) =>
          `- Km ${c.startKm}${c.endKm ? `–${c.endKm}` : ""}: ${c.description} [Doc: ${ext.fileName}, p.${c.pageNumber}]`
      )
    );
    if (chainageObs.length > 0) {
      const obsLines = chainageObs.slice(0, 5).map((obs) => {
        const idx = sortedObs.indexOf(obs) + 1;
        const page = obs.sourcePage ? `p.${obs.sourcePage}` : "p.1";
        return `- **#${idx} ${obs.title}:** ${obs.description} [Obs #${idx}: ${obs.sourceDoc}, ${page}]`;
      });
      return `Here are the chainage & schedule discrepancies identified in ${projectLabel}:\n\n${obsLines.join("\n")}`;
    }
    if (chainageEntries.length > 0) {
      return `Extracted chainages from ${projectLabel} documents:\n\n${chainageEntries.join("\n")}`;
    }
  }

  // Default summary response
  const docSummary = payload.extractedData
    .slice(0, 4)
    .map((ext) => `- **${ext.fileName}**: ${ext.summary || "Extracted"} [Doc: ${ext.fileName}, p.1]`)
    .join("\n");

  return [
    `Here is what I found in **${projectLabel}** (${payload.documents.length} documents, ${sortedObs.length} observations, Consistency Score: **${payload.project?.consistencyScore ?? 0}%**):`,
    docSummary ? `\n**Documents:**\n${docSummary}` : "",
    sortedObs.length > 0
      ? `\n**Top Observation:** #1 ${sortedObs[0].title} (${sortedObs[0].severity.toUpperCase()}) [Obs #1: ${sortedObs[0].sourceDoc}, p.${sortedObs[0].sourcePage ?? "1"}]`
      : "",
    `\nTry asking about specific chainages, critical IRC violations, or \`Explain observation #1\`.`,
  ]
    .filter(Boolean)
    .join("\n");
}
