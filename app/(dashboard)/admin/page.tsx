"use client";

/**
 * /admin — Real PDF Ingestion UI
 * Upgrade 1: Wires actual NHAI PDFs into the pipeline end-to-end.
 * Judges can run the full ingest (parse → AI extract → validate → Firestore)
 * with a single button click and watch live log output.
 */

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { FileText, Zap, CheckCircle, AlertTriangle, Loader2, ChevronRight, Terminal } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";

const PDF_FILES = [
  { name: "Schedule A (NH-753B).pdf", category: "schedule_a", label: "Schedule A — Site & ROW" },
  { name: "Schedule B (NH-753B).pdf", category: "schedule_b", label: "Schedule B — Scope of Work" },
  { name: "Schedule C (NH-753B).pdf", category: "schedule_c", label: "Schedule C — Project Facilities" },
  { name: "Schedule D (NH-753B).pdf", category: "schedule_d", label: "Schedule D — Specifications" },
  { name: "NH 753B Draft DPR (Main Report)-R1.pdf", category: "dpr", label: "Main DPR Report (R1)" },
  { name: "NH 753B - Pavement Design Report.pdf", category: "other", label: "Pavement Design Report" },
  { name: "NH 753B Traffic Survey Report.pdf", category: "other", label: "Traffic Survey Report" },
];

type IngestStatus = "idle" | "running" | "done" | "error";

export default function AdminIngestPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [status, setStatus] = useState<IngestStatus>("idle");
  const [result, setResult] = useState<{
    projectId?: string;
    documentsIngested?: number;
    observationCount?: number;
    consistencyScore?: number;
    severityCounts?: Record<string, number>;
    error?: string;
    log?: string[];
  } | null>(null);
  const [logLines, setLogLines] = useState<string[]>([]);
  // The ingest secret is typed by the operator; it is never bundled into client code.
  const [ingestSecret, setIngestSecret] = useState("");
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logLines]);

  async function runIngest() {
    if (!user) { toast.error("You must be logged in to run ingestion."); return; }
    if (!ingestSecret.trim()) { toast.error("Enter the ingest secret first."); return; }
    setStatus("running");
    setLogLines(["▶ Starting real PDF ingestion pipeline…", "   This takes 2–4 minutes (7 PDFs × AI extraction)"]);
    setResult(null);

    try {
      const res = await fetch("/api/admin/ingest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${ingestSecret.trim()}`,
        },
        body: JSON.stringify({ uid: user.uid }),
      });

      const json = await res.json();
      if (json.log) setLogLines(json.log);

      if (json.success) {
        setStatus("done");
        setResult(json);
      } else {
        setStatus("error");
        setResult({ error: json.error || "Unknown error" });
      }
    } catch (err) {
      setStatus("error");
      setResult({ error: err instanceof Error ? err.message : "Network error" });
    }
  }

  async function dryRun() {
    if (!ingestSecret.trim()) { toast.error("Enter the ingest secret first."); return; }
    setStatus("running");
    setLogLines(["▶ Starting dry-run (PDF parse only, no AI / no Firestore)…"]);
    setResult(null);

    const res = await fetch("/api/admin/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${ingestSecret.trim()}` },
      body: JSON.stringify({ uid: user?.uid || "dry-run", dryRun: true }),
    });
    const json = await res.json();
    if (json.log) setLogLines(json.log);
    setStatus(json.success ? "done" : "error");
    setResult(json);
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">
      {/* Header */}
      <div className="surface-card rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center">
            <Zap className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-foreground">
              Real Data Ingestion Console
            </h1>
            <p className="text-xs text-muted">
              Batch-process the 7 NH-753B source PDFs through text chunking, AI extraction, and IRC validation.
            </p>
          </div>
        </div>
        <div className="p-3 rounded-xl bg-surface-2 border border-border text-xs text-muted">
          <strong className="text-foreground">What this does:</strong> Reads the actual NH-753B DPR &amp; Schedule A–D PDFs from disk, extracts structured tables/chainages/design parameters with Gemini, runs all 45+ IRC &amp; MoRTH rules, and persists the project to Firestore.
        </div>
      </div>

      {/* PDF file list */}
      <div className="surface-card rounded-2xl p-6 space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-2">
          <FileText className="w-4 h-4 text-primary" /> Source NHAI Documents (7 PDFs)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {PDF_FILES.map((f) => (
            <div key={f.name} className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-surface-2/70 border border-border text-xs">
              <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="font-medium text-foreground">{f.label}</span>
              <span className="ml-auto font-mono text-[10px] px-2 py-0.5 rounded-md bg-surface border border-border text-muted capitalize">
                {f.category.replace(/_/g, " ")}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Pipeline steps */}
      <div className="surface-card rounded-2xl p-6 space-y-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Ingestion Pipeline
        </h2>
        <div className="flex flex-wrap gap-2 items-center text-xs">
          {["Read disk PDFs", "pdf-parse chunks", "AI extraction", "Store ExtractedData", "IRC validation", "Save Observations"].map((step, i, arr) => (
            <span key={step} className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-surface-2 border border-border text-foreground font-medium">
                {step}
              </span>
              {i < arr.length - 1 && <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />}
            </span>
          ))}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ingest-secret" className="text-xs font-medium text-foreground">
            Ingest secret
          </label>
          <input
            id="ingest-secret"
            type="password"
            autoComplete="off"
            value={ingestSecret}
            onChange={(e) => setIngestSecret(e.target.value)}
            placeholder="Value of INGEST_SECRET on the server"
            className="w-full max-w-sm px-3 py-2 rounded-lg bg-surface-2 border border-border text-xs text-foreground"
          />
          <p className="text-[11px] text-muted">
            Developer tool: also requires ENABLE_ADMIN_INGEST=1 when running in production.
          </p>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap gap-3 pt-2">
          <button
            onClick={runIngest}
            disabled={status === "running"}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-xs transition-all shadow-sm cursor-pointer"
          >
            {status === "running" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
            {status === "running" ? "Processing…" : "Run Full Ingest"}
          </button>
          <button
            onClick={dryRun}
            disabled={status === "running"}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-2 hover:bg-surface disabled:opacity-50 border border-border text-foreground font-medium text-xs transition-all cursor-pointer"
          >
            Dry Run (PDF parse only)
          </button>
        </div>
      </div>

      {/* Live log */}
      <AnimatePresence>
        {(status !== "idle" || logLines.length > 0) && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-xl border border-zinc-700/50 overflow-hidden"
          >
            <div className="flex items-center gap-2 px-4 py-2 bg-zinc-800/80 border-b border-zinc-700/50">
              <Terminal className="w-4 h-4 text-zinc-400" />
              <span className="text-xs font-medium text-zinc-300">Ingest Log</span>
              {status === "running" && <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin ml-auto" />}
            </div>
            <div
              ref={logRef}
              className="bg-zinc-900 font-mono text-xs text-zinc-300 p-4 max-h-96 overflow-y-auto space-y-0.5"
            >
              {logLines.map((line, i) => (
                <div key={i} className={
                  line.includes("✔") ? "text-emerald-400" :
                  line.includes("✗") || line.includes("❌") ? "text-red-400" :
                  line.includes("⚠") ? "text-yellow-400" :
                  line.includes("──") || line.includes("╔") || line.includes("╚") || line.includes("║") ? "text-blue-400" :
                  "text-zinc-300"
                }>
                  {line}
                </div>
              ))}
              {status === "running" && (
                <div className="text-zinc-500 animate-pulse">▮</div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Result card */}
      <AnimatePresence>
        {status === "done" && result?.projectId && (
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 space-y-4"
          >
            <div className="flex items-center gap-3">
              <CheckCircle className="w-5 h-5 text-emerald-400" />
              <h3 className="font-bold text-emerald-300">Ingestion Complete — Real Data Live!</h3>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: "Documents", value: result.documentsIngested ?? 0 },
                { label: "Observations", value: result.observationCount ?? 0 },
                { label: "Consistency", value: `${result.consistencyScore ?? 0}%` },
                { label: "Project ID", value: (result.projectId || "").slice(0, 8) + "…" },
              ].map((s) => (
                <div key={s.label} className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-3 text-center">
                  <div className="text-xl font-bold text-emerald-300">{s.value}</div>
                  <div className="text-xs text-emerald-500">{s.label}</div>
                </div>
              ))}
            </div>

            {result.severityCounts && (
              <div className="flex gap-3 flex-wrap text-xs">
                {Object.entries(result.severityCounts).map(([sev, count]) => (
                  <span key={sev} className={`px-2 py-1 rounded-full font-semibold ${
                    sev === "critical" ? "bg-red-500/20 text-red-400" :
                    sev === "major" ? "bg-orange-500/20 text-orange-400" :
                    sev === "minor" ? "bg-yellow-500/20 text-yellow-400" :
                    "bg-blue-500/20 text-blue-400"
                  }`}>
                    {count} {sev}
                  </span>
                ))}
              </div>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => router.push(`/projects/${result.projectId}`)}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors"
              >
                View Project →
              </button>
              <button
                onClick={() => router.push(`/projects/${result.projectId}/validation`)}
                className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-zinc-300 text-sm font-medium transition-colors"
              >
                View Validation →
              </button>
            </div>
          </motion.div>
        )}

        {status === "error" && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 flex gap-3"
          >
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-red-300">Ingest failed</p>
              <p className="text-sm text-red-400 mt-1">{result?.error}</p>
              <p className="text-xs text-zinc-500 mt-1">Check the log above for details. Make sure the dev server is running.</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
