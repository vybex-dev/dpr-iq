"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  FileText,
  FileSpreadsheet,
  Map,
  Eye,
  Trash2,
  ExternalLink,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Upload,
  Sparkles,
} from "lucide-react";
import {
  CATEGORY_LABELS,
  type DocumentStatus,
  type ProjectDocument,
} from "@/lib/types";
import { runDocumentExtraction } from "@/lib/ai/extractClient";
import { DocumentPreview } from "./DocumentPreview";

interface DocumentListProps {
  documents: ProjectDocument[];
  onDelete?: (doc: ProjectDocument) => void;
  onUpdated?: (doc: ProjectDocument) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(fileName: string) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".xlsx") || lower.endsWith(".xls"))
    return FileSpreadsheet;
  if (lower.endsWith(".kmz") || lower.endsWith(".kml") || lower.endsWith(".dwg"))
    return Map;
  return FileText;
}

const STATUS_STYLE: Record<
  DocumentStatus,
  { label: string; className: string; icon: React.ElementType }
> = {
  uploading: {
    label: "Uploading",
    className: "bg-blue-500/10 text-blue-400 border-blue-500/30",
    icon: Upload,
  },
  parsing: {
    label: "Parsing",
    className: "bg-indigo-500/10 text-indigo-400 border-indigo-500/30",
    icon: Loader2,
  },
  extracted: {
    label: "AI Extracted",
    className: "bg-violet-500/10 text-violet-400 border-violet-500/30",
    icon: Sparkles,
  },
  ready: {
    label: "Parsed",
    className: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
    icon: CheckCircle2,
  },
  error: {
    label: "Error",
    className: "bg-red-500/10 text-red-400 border-red-500/30",
    icon: AlertCircle,
  },
};

export function DocumentList({
  documents,
  onDelete,
  onUpdated,
}: DocumentListProps) {
  const [previewDoc, setPreviewDoc] = useState<ProjectDocument | null>(null);
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);

  const handleExtract = async (doc: ProjectDocument) => {
    setExtractingId(doc.id);
    setExtractError(null);
    try {
      const { updatedDoc } = await runDocumentExtraction(doc);
      onUpdated?.(updatedDoc);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Extraction failed";
      setExtractError(`${doc.fileName}: ${msg}`);
    } finally {
      setExtractingId(null);
    }
  };

  if (documents.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-14 rounded-xl border border-dashed border-border text-center">
        <div className="h-12 w-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center mb-3">
          <FileText className="h-6 w-6 text-blue-400" />
        </div>
        <h3 className="text-sm font-semibold text-foreground">
          No documents uploaded yet
        </h3>
        <p className="text-xs text-muted mt-1 max-w-xs">
          Use the upload zone above to add DPR reports, Schedules A–D, BOQs, or
          alignment drawings.
        </p>
      </div>
    );
  }

  return (
    <>
      {extractError && (
        <div className="mb-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {extractError}
        </div>
      )}
      <div className="rounded-xl border border-border bg-surface overflow-hidden">
        <div className="divide-y divide-border">
          {documents.map((doc, idx) => {
            const Icon = getFileIcon(doc.fileName);
            const status = STATUS_STYLE[doc.status] ?? STATUS_STYLE.ready;
            const StatusIcon = status.icon;
            const isExtracting = extractingId === doc.id;
            const canInspect =
              doc.status === "ready" || doc.status === "extracted";

            return (
              <motion.div
                key={doc.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.03 }}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-surface-2/40 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="h-9 w-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
                    <Icon className="h-4 w-4 text-indigo-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {doc.fileName}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-muted">
                      <span className="px-1.5 py-0.5 rounded bg-surface-2 text-foreground/80 font-medium">
                        {CATEGORY_LABELS[doc.category] ?? doc.category}
                      </span>
                      <span>{formatBytes(doc.fileSizeBytes)}</span>
                      {doc.pageCount ? (
                        <span>· {doc.pageCount} pages</span>
                      ) : null}
                      {doc.chunkCount ? (
                        <span>· {doc.chunkCount} chunks</span>
                      ) : null}
                      {doc.errorMessage && (
                        <span className="text-red-400 truncate max-w-xs">
                          · {doc.errorMessage}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border ${status.className}`}
                  >
                    <StatusIcon
                      className={`h-3 w-3 ${
                        doc.status === "parsing" ? "animate-spin" : ""
                      }`}
                    />
                    {status.label}
                  </span>

                  {canInspect && (
                    <button
                      type="button"
                      onClick={() => handleExtract(doc)}
                      disabled={isExtracting}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-500/30 bg-indigo-500/10 text-indigo-400 text-[11px] font-semibold hover:bg-indigo-500/20 disabled:opacity-50 transition-colors"
                      title="Extract tables, chainages, structures & quantities with AI"
                    >
                      {isExtracting ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="h-3 w-3" />
                      )}
                      {isExtracting
                        ? "Extracting…"
                        : doc.status === "extracted"
                        ? "Re-extract"
                        : "Extract AI"}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    disabled={!canInspect}
                    className="p-1.5 rounded-lg border border-border text-muted hover:text-foreground hover:bg-surface-2 disabled:opacity-40 transition-colors"
                    title="Inspect AI data & text chunks"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>

                  {doc.fileURL && (
                    <a
                      href={doc.fileURL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg border border-border text-muted hover:text-foreground hover:bg-surface-2 transition-colors"
                      title="Open original file"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}

                  {onDelete && (
                    <button
                      type="button"
                      onClick={() => onDelete(doc)}
                      className="p-1.5 rounded-lg border border-border text-muted hover:text-red-400 hover:border-red-500/30 hover:bg-red-500/10 transition-colors"
                      title="Delete document"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>

      <DocumentPreview
        document={previewDoc}
        onClose={() => setPreviewDoc(null)}
        onUpdated={(updated) => {
          setPreviewDoc(updated);
          onUpdated?.(updated);
        }}
      />
    </>
  );
}
