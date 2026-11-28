import * as XLSX from "xlsx";
import type {
  GeneratedReport,
  Observation,
  ProjectDocument,
} from "@/lib/types";

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function buildObservationRows(observations: Observation[]) {
  return observations.map((o, idx) => ({
    "#": idx + 1,
    Severity: o.severity.toUpperCase(),
    "Check Type": o.checkType,
    Status: o.status,
    Title: o.title,
    Description: o.description,
    "Source Document": o.sourceDoc,
    Page: o.sourcePage ?? "",
    "Extracted Value": o.extractedValue ?? "",
    "Required Value": o.requiredValue ?? "",
    "Code Reference": o.codeReference ?? "",
    "Suggested Action": o.suggestedAction ?? "",
  }));
}

export function exportObservationsExcel(
  highwayCode: string,
  observations: Observation[],
  report?: GeneratedReport | null
) {
  const wb = XLSX.utils.book_new();
  const obsSheet = XLSX.utils.json_to_sheet(buildObservationRows(observations));
  XLSX.utils.book_append_sheet(wb, obsSheet, "Observations");

  if (report) {
    const summaryRows = [
      { Field: "Project Name", Value: report.projectName },
      { Field: "Highway Code", Value: report.highwayCode },
      { Field: "Approval Status", Value: report.approvalStatus },
      { Field: "Consistency Score", Value: `${report.consistencyScore}%` },
      { Field: "Executive Summary", Value: report.executiveSummary },
      { Field: "Key Risks", Value: report.keyRisks.join(" | ") },
      { Field: "Recommendations", Value: report.recommendations.join(" | ") },
    ];
    const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, summarySheet, "Executive Summary");
  }

  XLSX.writeFile(wb, `${highwayCode || "DPR"}_Audit_Observations.xlsx`);
}

export function exportObservationsCSV(
  highwayCode: string,
  observations: Observation[]
) {
  const ws = XLSX.utils.json_to_sheet(buildObservationRows(observations));
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  triggerDownload(blob, `${highwayCode || "DPR"}_Audit_Observations.csv`);
}

export function exportReportJSON(
  report: GeneratedReport,
  observations: Observation[],
  documents: ProjectDocument[]
) {
  const payload = {
    exportedAt: new Date().toISOString(),
    project: {
      id: report.projectId,
      name: report.projectName,
      highwayCode: report.highwayCode,
      consistencyScore: report.consistencyScore,
      approvalStatus: report.approvalStatus,
    },
    executiveSummary: report.executiveSummary,
    keyRisks: report.keyRisks,
    recommendations: report.recommendations,
    documents: documents.map((d) => ({
      id: d.id,
      fileName: d.fileName,
      category: d.category,
      pageCount: d.pageCount ?? null,
      status: d.status,
    })),
    observations,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  triggerDownload(blob, `${report.highwayCode || "DPR"}_Audit_Report.json`);
}

export function exportReportMarkdown(
  report: GeneratedReport,
  observations: Observation[]
) {
  const generatedStr =
    report.generatedAt instanceof Date
      ? report.generatedAt.toISOString()
      : String(report.generatedAt);

  const lines = [
    `# NHAI DPR-IQ Technical Audit Report`,
    `**Project:** ${report.projectName} (${report.highwayCode})`,
    `**Approval Status:** ${report.approvalStatus}`,
    `**Consistency Score:** ${report.consistencyScore}%`,
    `**Generated:** ${generatedStr}`,
    ``,
    `## Executive Summary`,
    report.executiveSummary,
    ``,
    `## Key Risks`,
    ...report.keyRisks.map((r) => `- ${r}`),
    ``,
    `## Recommendations`,
    ...report.recommendations.map((r) => `- ${r}`),
    ``,
    `## Observations (${observations.length})`,
    ...observations.map(
      (o, i) =>
        `### ${i + 1}. [${o.severity.toUpperCase()}] ${o.title}\n- **Source:** ${o.sourceDoc} ${o.sourcePage ?? ""}\n- **Description:** ${o.description}\n${o.codeReference ? `- **Code Ref:** ${o.codeReference}\n` : ""}${o.suggestedAction ? `- **Suggested Action:** ${o.suggestedAction}\n` : ""}`
    ),
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
  triggerDownload(blob, `${report.highwayCode || "DPR"}_Audit_Report.md`);
}
