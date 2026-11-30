"use client";

import { authFetch } from "@/lib/firebase/authFetch";
import { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Check,
  Download,
  FileDown,
  FileJson,
  FileSpreadsheet,
  Loader2,
  Mail,
  Send,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthContext } from "@/components/providers/AuthProvider";
import {
  getUserProjects,
  getProjectDocuments,
  getProjectObservations,
  getProjectReport,
  saveGeneratedReport,
} from "@/lib/firebase/firestore";
import { ReportViewer } from "@/components/report/ReportViewer";
import { SkeletonCard } from "@/components/ui/Skeleton";
import {
  exportObservationsCSV,
  exportObservationsExcel,
  exportReportJSON,
  exportReportMarkdown,
} from "@/lib/export/reportExporters";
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

  const [sharing, setSharing] = useState(false);
  const [copiedShareUrl, setCopiedShareUrl] = useState<string | null>(null);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailTo, setEmailTo] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);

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
        setCopiedShareUrl(null);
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
      const res = await authFetch("/api/report/generate", {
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
        toast.success("NHAI Audit Report synthesized");
      } else {
        toast.error("Failed to generate report");
      }
    } catch {
      toast.error("Network error while generating report");
    } finally {
      setGenerating(false);
    }
  };

  const handleExcel = useCallback(() => {
    if (!activeProject) return;
    exportObservationsExcel(activeProject.highwayCode, observations, report);
    toast.success("Exported Excel spreadsheet (.xlsx)");
  }, [activeProject, observations, report]);

  // Listen for global 'E' keyboard shortcut
  useEffect(() => {
    const onExport = () => {
      if (report) {
        handleExcel();
      }
    };
    window.addEventListener("dpr-iq:export-report", onExport);
    return () => window.removeEventListener("dpr-iq:export-report", onExport);
  }, [report, handleExcel]);

  const handleShareLink = async () => {
    if (!activeProject || !report) return;
    setSharing(true);
    try {
      const res = await authFetch("/api/reports/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: activeProject.id,
          report: {
            ...report,
            generatedAt: report.generatedAt.toISOString(),
          },
          observations: observations.map((o) => ({
            ...o,
            createdAt: o.createdAt.toISOString(),
          })),
          documents: documents.map((d) => ({
            ...d,
            uploadedAt: d.uploadedAt.toISOString(),
            extractedAt: d.extractedAt?.toISOString(),
          })),
        }),
      });
      const json = (await res.json()) as { sharePath?: string; error?: string };
      if (!res.ok || !json.sharePath) {
        throw new Error(json.error ?? "Could not create share link");
      }
      const fullUrl = `${window.location.origin}${json.sharePath}`;
      setCopiedShareUrl(fullUrl);
      await navigator.clipboard.writeText(fullUrl).catch(() => {});
      toast.success("Public read-only share link copied to clipboard");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to create share link"
      );
    } finally {
      setSharing(false);
    }
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!report || !emailTo.trim()) return;
    setSendingEmail(true);
    try {
      const res = await authFetch("/api/reports/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: emailTo.trim(),
          report,
          observations,
          shareUrl: copiedShareUrl ?? undefined,
        }),
      });
      const json = (await res.json()) as {
        sent?: boolean;
        fallback?: string;
        mailtoUrl?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? "Email failed");

      if (json.sent) {
        toast.success(`Report summary emailed to ${emailTo.trim()}`);
        setEmailModalOpen(false);
        setEmailTo("");
      } else if (json.mailtoUrl) {
        window.open(json.mailtoUrl, "_blank");
        toast.info("Opened your email client with pre-filled audit summary");
        setEmailModalOpen(false);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send email");
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-fade-in">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            Reports &amp; Exports
          </h1>
          <p className="text-sm text-muted mt-1">
            Generate NHAI-branded AI review reports, export to PDF / Excel / CSV / JSON, or share publicly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
                onClick={handleExcel}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-surface text-xs font-semibold text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-500" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!activeProject) return;
                  exportObservationsCSV(activeProject.highwayCode, observations);
                  toast.success("Exported CSV spreadsheet");
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-surface text-xs font-semibold text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
              >
                <FileDown className="h-4 w-4 text-sky-400" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  exportReportJSON(report, observations, documents);
                  toast.success("Exported structured JSON");
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-surface text-xs font-semibold text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
              >
                <FileJson className="h-4 w-4 text-amber-400" />
                JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  exportReportMarkdown(report, observations);
                  toast.success("Exported Markdown report");
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-surface text-xs font-semibold text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
              >
                <FileDown className="h-4 w-4" />
                Markdown
              </button>
              <button
                type="button"
                onClick={() => void handleShareLink()}
                disabled={sharing}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-surface text-xs font-semibold text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
              >
                {copiedShareUrl ? (
                  <Check className="h-4 w-4 text-emerald-500" />
                ) : (
                  <Share2 className="h-4 w-4 text-primary" />
                )}
                {sharing ? "Sharing…" : copiedShareUrl ? "Link Copied" : "Share Link"}
              </button>
              <button
                type="button"
                onClick={() => setEmailModalOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-surface text-xs font-semibold text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
              >
                <Mail className="h-4 w-4 text-violet-400" />
                Email
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-surface text-xs font-semibold text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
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
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white text-xs font-semibold shadow-glow hover:opacity-95 disabled:opacity-50 transition-all cursor-pointer"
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

      {/* Inline Share URL Banner */}
      {copiedShareUrl && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs">
          <span className="text-emerald-500 font-medium">
            Public read-only link ready (no login needed):{" "}
            <a
              href={copiedShareUrl}
              target="_blank"
              rel="noreferrer"
              className="underline font-mono"
            >
              {copiedShareUrl}
            </a>
          </span>
          <button
            type="button"
            onClick={() => setCopiedShareUrl(null)}
            className="text-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Email Summary Bar */}
      {emailModalOpen && report && (
        <form
          onSubmit={handleSendEmail}
          className="no-print flex flex-wrap items-center gap-2.5 rounded-xl border border-border bg-surface p-3.5 shadow-card"
        >
          <Mail className="h-4 w-4 text-primary shrink-0" />
          <input
            type="email"
            required
            value={emailTo}
            onChange={(e) => setEmailTo(e.target.value)}
            placeholder="Enter recipient email (e.g. pd-nhai@gov.in)…"
            className="flex-1 min-w-[220px] rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <button
            type="submit"
            disabled={sendingEmail}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50 cursor-pointer"
          >
            {sendingEmail ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Send Summary
          </button>
          <button
            type="button"
            onClick={() => setEmailModalOpen(false)}
            className="rounded-lg p-1.5 text-muted hover:bg-surface-2 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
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
