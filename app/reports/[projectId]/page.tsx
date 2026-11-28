"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import {
  Download,
  FileSpreadsheet,
  FileJson,
  Loader2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { ReportViewer } from "@/components/report/ReportViewer";
import {
  exportObservationsExcel,
  exportReportJSON,
} from "@/lib/export/reportExporters";
import type { SharedReportSnapshot } from "@/lib/share/shareStore";
import type {
  GeneratedReport,
  Observation,
  ProjectDocument,
} from "@/lib/types";

export default function PublicSharedReportPage() {
  const params = useParams<{ projectId: string }>();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const projectId = params.projectId ?? "";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<GeneratedReport | null>(null);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);

  useEffect(() => {
    if (!projectId || !token) {
      setError("Missing share token.");
      setLoading(false);
      return;
    }

    let active = true;
    fetch(
      `/api/reports/share?projectId=${encodeURIComponent(projectId)}&token=${encodeURIComponent(token)}`
    )
      .then(async (res) => {
        const json = (await res.json()) as SharedReportSnapshot & {
          error?: string;
        };
        if (!res.ok) throw new Error(json.error ?? "Report not found");
        return json;
      })
      .then((snap) => {
        if (!active) return;
        setReport({
          ...snap.report,
          generatedAt: new Date(snap.report.generatedAt),
        });
        setObservations(
          snap.observations.map((o) => ({
            ...o,
            createdAt: new Date(o.createdAt),
          }))
        );
        setDocuments(
          snap.documents.map((d) => ({
            ...d,
            uploadedAt: new Date(d.uploadedAt),
            extractedAt: d.extractedAt ? new Date(d.extractedAt) : undefined,
          }))
        );
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load shared report"
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [projectId, token]);

  if (loading) {
    return (
      <div className="min-h-dvh bg-canvas flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm text-muted">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Loading shared NHAI audit report…
        </div>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="min-h-dvh bg-canvas flex items-center justify-center px-4">
        <div className="max-w-md w-full rounded-2xl border border-border bg-surface p-8 text-center space-y-3 shadow-card">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
            <ShieldAlert className="h-6 w-6 text-red-400" />
          </div>
          <h1 className="font-display text-lg font-bold text-foreground">
            Shared Report Unavailable
          </h1>
          <p className="text-xs text-muted leading-relaxed">
            {error ?? "This share link is invalid or has expired."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-canvas py-8 px-4 sm:px-6">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-5 py-3.5 shadow-card">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 font-semibold text-emerald-500">
              <ShieldCheck className="h-3.5 w-3.5" />
              Public Read-Only Report
            </span>
            <span className="text-muted">
              Shared via DPR-IQ · No login required
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportObservationsExcel(report.highwayCode, observations, report)
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-surface transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => exportReportJSON(report, observations, documents)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-surface transition-colors cursor-pointer"
            >
              <FileJson className="h-3.5 w-3.5 text-amber-500" />
              JSON
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Print / PDF
            </button>
          </div>
        </div>

        <ReportViewer
          report={report}
          observations={observations}
          documents={documents}
        />
      </div>
    </div>
  );
}
