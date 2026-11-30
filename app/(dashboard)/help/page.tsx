"use client";

import { motion } from "framer-motion";
import {
  FolderKanban,
  UploadCloud,
  Sparkles,
  CheckSquare,
  FileBarChart2,
  BookOpen,
} from "lucide-react";

const STEPS = [
  {
    step: "01",
    icon: FolderKanban,
    title: "Create or Load a Project",
    desc: "Start a new highway corridor project (e.g. NH-753B) or click 'Load NH-753B Demo' on the Projects page to explore real NHAI schedules.",
  },
  {
    step: "02",
    icon: UploadCloud,
    title: "Upload & Parse DPR PDFs",
    desc: "Drag-and-drop DPR chapters, Schedules A–D, BOQs (PDF or Excel) and the alignment KMZ/KML. Text is chunked page by page and stored in Firestore.",
  },
  {
    step: "03",
    icon: Sparkles,
    title: "Extract Structured Intelligence",
    desc: "Click 'Extract AI' on any document to pull chainages, bridge/culvert inventories, IRC geometric parameters, and BOQ tables using Gemini 3.8 Flash (Qwen on Groq as fallback).",
  },
  {
    step: "04",
    icon: CheckSquare,
    title: "Run Live Validation & Export Report",
    desc: "Stream IRC compliance, cross-schedule and BOQ checks, open the evidence for each finding, accept / reject / edit it as the reviewing officer, then generate and export the audit report.",
  },
];

const IRC_CODES = [
  { code: "IRC:73-1980", scope: "Geometric Design Standards for Rural (Non-Urban) Highways" },
  { code: "IRC:38-1988", scope: "Guidelines for Design of Horizontal Curves for Highways & Design Tables" },
  { code: "IRC:SP:84-2019", scope: "Manual of Specifications & Standards for Four-Laning of Highways (PPP)" },
  { code: "IRC:37-2018", scope: "Guidelines for the Design of Flexible Pavements" },
  { code: "IRC:5-2015", scope: "Standard Specifications & Code of Practice for Road Bridges (General Features of Design)" },
  { code: "MoRTH Specifications (5th Rev.)", scope: "Specifications for Road and Bridge Works" },
];

export default function HelpPage() {
  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-foreground">
          Help & Onboarding Guide
        </h1>
        <p className="text-sm text-muted mt-1">
          End-to-end workflow for reviewing National Highway DPRs with DPR-IQ.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {STEPS.map((s, idx) => (
          <motion.div
            key={s.step}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05 }}
            className="rounded-xl border border-border bg-surface p-5 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <div className="h-9 w-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
                <s.icon className="h-4 w-4 text-indigo-400" />
              </div>
              <span className="text-xs font-mono font-bold text-indigo-400">
                STEP {s.step}
              </span>
            </div>
            <h3 className="text-sm font-semibold text-foreground">{s.title}</h3>
            <p className="text-xs text-muted leading-relaxed">{s.desc}</p>
          </motion.div>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-surface p-6 space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-indigo-400" />
          <h2 className="text-sm font-semibold text-foreground">
            Built-in IRC & NHAI Standards Reference
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {IRC_CODES.map((item) => (
            <div
              key={item.code}
              className="rounded-lg border border-border bg-background p-3 text-xs"
            >
              <p className="font-bold text-indigo-400">{item.code}</p>
              <p className="text-muted mt-0.5">{item.scope}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-5 flex items-center gap-3 text-xs text-muted">
        <FileBarChart2 className="h-5 w-5 text-indigo-400 shrink-0" />
        <span>
          <strong className="text-foreground">Tip for PDF Export:</strong> Open
          any generated report on the Reports page and click{" "}
          <strong className="text-foreground">Export PDF</strong> to save a
          clean, NHAI-branded multi-page PDF via your browser print dialog.
        </span>
      </div>
    </div>
  );
}
