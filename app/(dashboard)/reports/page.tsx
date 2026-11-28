"use client";

import { useEffect, useState } from "react";
import {
  BarChart3,
  Download,
  FileDown,
  Loader2,
  Sparkles,
} from "lucide-react";
import { useAuthContext } from "@/components/providers/AuthProvider";
import {
  getUserProjects,
  getProjectDocuments,
  getProjectObservations,
  getProjectReport,
  saveGeneratedReport,
} from "@/lib/firebase/firestore";
import { ReportViewer } from "@/components/report/ReportViewer";
import type {
  GeneratedReport,
  Observation,
  Project,
  ProjectDocument,
} from "@/lib/types";

export default function ReportsPage() {
  const { user } = useAuthContext();

  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [report, setReport] = useState<GeneratedReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);

    const urlProjectId =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("projectId")
        : null;

    getUserProjects(user.uid)
      .then((list) => {
        if (!active) return;
        setProjects(list);
        if (urlProjectId && list.some((p) => p.id === urlProjectId)) {
          setSelectedProjectId(urlProjectId);
        } else if (list.length > 0) {
          setSelectedProjectId(list[0].id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user || !selectedProjectId) return;
    let active = true;
    Promise.all([
      getProjectDocuments(selectedProjectId, user.uid),
      getProjectObservations(selectedProjectId, user.uid),
      getProjectReport(selectedProjectId),
    ])
      .then(([docs, obs, rep]) => {
        if (!active) return;
        setDocuments(docs);
        setObservations(obs);
        setReport(rep);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, selectedProjectId]);

  const activeProject = projects.find((p) => p.id === selectedProjectId);

  const handleGenerate = async () => {
    if (!user || !activeProject) return;
    setGenerating(true);
    try {
      const res = await fetch("/api/report/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectName: activeProject.name,
          highwayCode: activeProject.highwayCode,
          consistencyScore: activeProject.consistencyScore,
          documentCount: documents.length,
          observations,
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        report?: Omit<
          GeneratedReport,
          "id" | "projectId" | "ownerId" | "generatedAt"
        >;
      };
      if (res.ok && json.success && json.report) {
        const saved = await saveGeneratedReport(
          activeProject.id,
          user.uid,
          json.report
        );
        setReport(saved);
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadMarkdown = () => {
    if (!report) return;
    const lines = [
      `# NHAI DPR-IQ Technical Audit Report`,
      `**Project:** ${report.projectName} (${report.highwayCode})`,
      `**Approval Status:** ${report.approvalStatus}`,
      `**Consistency Score:** ${report.consistencyScore}%`,
      `**Generated:** ${report.generatedAt.toISOString()}`,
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
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${report.highwayCode || "DPR"}_Audit_Report.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-fade-in">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Reports</h1>
          <p className="text-sm text-muted mt-1">
            Generate NHAI-branded AI review reports and export to PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {projects.length > 0 && (
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="px-3.5 py-2 rounded-lg border border-border bg-surface text-xs font-medium text-foreground"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.highwayCode} — {p.name}
                </option>
              ))}
            </select>
          )}

          {report && (
            <>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-surface text-xs font-semibold text-foreground hover:bg-surface-2 transition-colors"
              >
                <FileDown className="h-4 w-4" />
                Markdown
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-surface text-xs font-semibold text-foreground hover:bg-surface-2 transition-colors"
              >
                <Download className="h-4 w-4 text-indigo-400" />
                Export PDF
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating || !activeProject}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white text-xs font-semibold shadow-glow hover:opacity-95 disabled:opacity-50 transition-all"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {generating
              ? "Generating…"
              : report
              ? "Regenerate Report"
              : "Generate AI Report"}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-muted">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-400 mr-2" />
          <span className="text-sm">Loading reports…</span>
        </div>
      ) : !report ? (
        <div className="flex flex-col items-center justify-center py-20 rounded-xl border border-dashed border-border text-center">
          <div className="h-14 w-14 rounded-2xl bg-green-500/10 border border-green-500/20 flex items-center justify-center mb-4">
            <BarChart3 className="h-7 w-7 text-green-400" />
          </div>
          <h3 className="text-base font-semibold text-foreground mb-2">
            No report generated yet
          </h3>
          <p className="text-sm text-muted max-w-md mb-5">
            {activeProject
              ? `Click "Generate AI Report" to synthesize an executive NHAI audit report for ${activeProject.highwayCode} with ${observations.length} observations.`
              : "Create a project and run AI validation first."}
          </p>
        </div>
      ) : (
        <ReportViewer
          report={report}
          observations={observations}
          documents={documents}
        />
      )}
    </div>
  );
}
