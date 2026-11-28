"use client";

import { ShieldCheck, AlertTriangle, CheckCircle2, FileText } from "lucide-react";
import { SeverityBadge } from "@/components/validation/SeverityBadge";
import type {
  GeneratedReport,
  Observation,
  ProjectDocument,
  Severity,
} from "@/lib/types";

interface ReportViewerProps {
  report: GeneratedReport;
  observations: Observation[];
  documents: ProjectDocument[];
}

export function ReportViewer({
  report,
  observations,
  documents,
}: ReportViewerProps) {
  const counts: Record<Severity, number> = {
    critical: 0,
    major: 0,
    minor: 0,
    advisory: 0,
  };
  for (const o of observations) {
    counts[o.severity] = (counts[o.severity] ?? 0) + 1;
  }

  const statusColor =
    report.approvalStatus === "Approved with Minor Comments"
      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30 print:text-emerald-700 print:border-emerald-400"
      : report.approvalStatus === "Conditional Approval"
      ? "bg-amber-500/10 text-amber-400 border-amber-500/30 print:text-amber-700 print:border-amber-400"
      : "bg-red-500/10 text-red-400 border-red-500/30 print:text-red-700 print:border-red-400";

  return (
    <div className="print-report surface-card rounded-2xl p-8 space-y-8">
      {/* NHAI Branded Header */}
      <div className="border-b-2 border-primary/30 pb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-foreground text-background flex items-center justify-center font-display font-bold text-sm">
              NH
            </div>
            <div>
              <p className="text-[11px] font-mono font-semibold uppercase tracking-widest text-primary print:text-blue-700">
                National Highways Authority of India · DPR-IQ Technical Audit
              </p>
              <h1 className="font-display text-xl font-bold text-foreground print:text-slate-900">
                {report.projectName}
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted print:text-slate-600 pt-1">
            <span>
              <strong>Highway Code:</strong> {report.highwayCode}
            </span>
            <span>·</span>
            <span>
              <strong>Documents Reviewed:</strong> {documents.length}
            </span>
            <span>·</span>
            <span>
              <strong>Generated:</strong>{" "}
              {report.generatedAt.toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })}
            </span>
          </div>
        </div>

        <div className="text-right space-y-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${statusColor}`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {report.approvalStatus}
          </span>
          <p className="text-xs text-muted print:text-slate-600">
            Consistency Score:{" "}
            <strong className="text-foreground print:text-slate-900 text-sm">
              {report.consistencyScore}%
            </strong>
          </p>
        </div>
      </div>

      {/* Executive Summary */}
      <section className="space-y-2 print-break-inside-avoid">
        <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-primary print:text-blue-700">
          1. Executive Summary
        </h2>
        <p className="text-sm text-foreground/90 print:text-slate-800 leading-relaxed">
          {report.executiveSummary}
        </p>
      </section>

      {/* Severity Summary Table */}
      <section className="space-y-3 print-break-inside-avoid">
        <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-400 print:text-indigo-700">
          2. Audit Summary Metrics
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="rounded-xl border border-border p-3.5 bg-background print:bg-slate-50">
            <p className="text-[11px] text-muted">Total Findings</p>
            <p className="text-xl font-bold text-foreground print:text-slate-900 mt-0.5">
              {observations.length}
            </p>
          </div>
          <div className="rounded-xl border border-red-500/25 p-3.5 bg-red-500/5">
            <p className="text-[11px] text-red-400 print:text-red-700">Critical</p>
            <p className="text-xl font-bold text-red-400 print:text-red-700 mt-0.5">
              {counts.critical}
            </p>
          </div>
          <div className="rounded-xl border border-orange-500/25 p-3.5 bg-orange-500/5">
            <p className="text-[11px] text-orange-400 print:text-orange-700">Major</p>
            <p className="text-xl font-bold text-orange-400 print:text-orange-700 mt-0.5">
              {counts.major}
            </p>
          </div>
          <div className="rounded-xl border border-yellow-500/25 p-3.5 bg-yellow-500/5">
            <p className="text-[11px] text-yellow-400 print:text-yellow-700">Minor</p>
            <p className="text-xl font-bold text-yellow-400 print:text-yellow-700 mt-0.5">
              {counts.minor}
            </p>
          </div>
          <div className="rounded-xl border border-blue-500/25 p-3.5 bg-blue-500/5">
            <p className="text-[11px] text-blue-400 print:text-blue-700">Advisory</p>
            <p className="text-xl font-bold text-blue-400 print:text-blue-700 mt-0.5">
              {counts.advisory}
            </p>
          </div>
        </div>
      </section>

      {/* Key Risks & Recommendations */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 print-break-inside-avoid">
        <section className="rounded-xl border border-border p-4 space-y-2.5">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-orange-400 print:text-orange-700">
            <AlertTriangle className="h-4 w-4" />
            3. Key Risks Identified
          </h3>
          <ul className="space-y-1.5 text-xs text-foreground/90 print:text-slate-800 list-disc pl-4">
            {report.keyRisks.length > 0 ? (
              report.keyRisks.map((r, i) => <li key={i}>{r}</li>)
            ) : (
              <li>No major risks flagged.</li>
            )}
          </ul>
        </section>

        <section className="rounded-xl border border-border p-4 space-y-2.5">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400 print:text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            4. Pre-Approval Recommendations
          </h3>
          <ul className="space-y-1.5 text-xs text-foreground/90 print:text-slate-800 list-disc pl-4">
            {report.recommendations.length > 0 ? (
              report.recommendations.map((r, i) => <li key={i}>{r}</li>)
            ) : (
              <li>Proceed with standard DPR sign-off.</li>
            )}
          </ul>
        </section>
      </div>

      {/* Detailed Evidence-Linked Observations Register */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-400 print:text-indigo-700">
          5. Detailed Evidence-Linked Observations ({observations.length})
        </h2>

        <div className="space-y-3">
          {observations.map((obs, idx) => (
            <div
              key={obs.id ?? idx}
              className="print-break-inside-avoid rounded-xl border border-border p-4 space-y-2 bg-background/50 print:bg-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-muted">
                    #{idx + 1}
                  </span>
                  <SeverityBadge severity={obs.severity} />
                  <span className="text-xs font-semibold text-foreground print:text-slate-900">
                    {obs.title}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-muted print:text-slate-600">
                  <FileText className="h-3 w-3" />
                  {obs.sourceDoc}
                  {obs.sourcePage ? ` (${obs.sourcePage})` : ""}
                </span>
              </div>

              <p className="text-xs text-muted print:text-slate-700 leading-relaxed">
                {obs.description}
              </p>

              {(obs.extractedValue || obs.requiredValue || obs.codeReference) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                  {obs.extractedValue && (
                    <div className="rounded bg-surface-2/60 print:bg-slate-100 px-2.5 py-1.5">
                      <span className="text-muted block">Found:</span>
                      <span className="font-mono text-foreground print:text-slate-900">
                        {obs.extractedValue}
                      </span>
                    </div>
                  )}
                  {obs.requiredValue && (
                    <div className="rounded bg-surface-2/60 print:bg-slate-100 px-2.5 py-1.5">
                      <span className="text-muted block">Required:</span>
                      <span className="font-mono text-foreground print:text-slate-900">
                        {obs.requiredValue}
                      </span>
                    </div>
                  )}
                  {obs.codeReference && (
                    <div className="rounded bg-surface-2/60 print:bg-slate-100 px-2.5 py-1.5">
                      <span className="text-muted block">Reference:</span>
                      <span className="font-medium text-foreground print:text-slate-900">
                        {obs.codeReference}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {obs.suggestedAction && (
                <p className="text-[11px] text-indigo-400 print:text-indigo-700 pt-1">
                  <strong>Action:</strong> {obs.suggestedAction}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Branded Footer */}
      <div className="border-t border-border pt-4 flex flex-wrap items-center justify-between text-[11px] text-muted print:text-slate-500">
        <span>
          Generated by DPR-IQ · AI-Powered NHAI DPR Review Platform
        </span>
        <span>Report ID: {report.id}</span>
      </div>
    </div>
  );
}
