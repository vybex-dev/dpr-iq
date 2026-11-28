"use client";

import { useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
} from "lucide-react";
import { uploadAndParseFile } from "@/lib/firebase/storage";
import {
  createDocumentRecord,
  updateDocumentRecord,
  saveDocumentChunks,
} from "@/lib/firebase/firestore";
import { useAuthContext } from "@/components/providers/AuthProvider";
import {
  CATEGORY_LABELS,
  type DocumentCategory,
  type ProjectDocument,
} from "@/lib/types";

interface UploadZoneProps {
  projectId: string;
  onDocumentAdded?: (doc: ProjectDocument) => void;
  onDocumentUpdated?: (doc: ProjectDocument) => void;
}

interface UploadQueueItem {
  localId: string;
  fileName: string;
  fileSizeBytes: number;
  category: DocumentCategory;
  stage: "uploading" | "parsing" | "saving" | "ready" | "error";
  progress: number;
  detail?: string;
}

export function inferDocumentCategory(fileName: string): DocumentCategory {
  const lower = fileName.toLowerCase();
  if (lower.includes("schedule a") || lower.includes("schedule_a") || lower.includes("schedule-a"))
    return "schedule_a";
  if (lower.includes("schedule b") || lower.includes("schedule_b") || lower.includes("schedule-b"))
    return "schedule_b";
  if (lower.includes("schedule c") || lower.includes("schedule_c") || lower.includes("schedule-c"))
    return "schedule_c";
  if (lower.includes("schedule d") || lower.includes("schedule_d") || lower.includes("schedule-d"))
    return "schedule_d";
  if (lower.includes("boq") || lower.includes("bill of quant")) return "boq";
  if (lower.includes("cost") || lower.includes("estimate") || lower.includes("abstract"))
    return "cost_estimate";
  if (
    lower.includes("tcs") ||
    lower.includes("drawing") ||
    lower.includes("alignment") ||
    lower.includes("plan") ||
    lower.includes("profile") ||
    lower.endsWith(".kmz") ||
    lower.endsWith(".kml") ||
    lower.endsWith(".dwg")
  )
    return "drawing";
  if (lower.includes("dpr") || lower.includes("report") || lower.includes("chapter"))
    return "dpr";
  return "other";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UploadZone({
  projectId,
  onDocumentAdded,
  onDocumentUpdated,
}: UploadZoneProps) {
  const { user } = useAuthContext();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [defaultCategory, setDefaultCategory] = useState<
    DocumentCategory | "auto"
  >("auto");
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const abortMapRef = useRef<Map<string, AbortController>>(new Map());

  const updateQueueItem = useCallback(
    (localId: string, patch: Partial<UploadQueueItem>) => {
      setQueue((prev) =>
        prev.map((item) =>
          item.localId === localId ? { ...item, ...patch } : item
        )
      );
    },
    []
  );

  const processFile = useCallback(
    async (file: File, chosenCategory: DocumentCategory) => {
      if (!user) return;
      const localId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const controller = new AbortController();
      abortMapRef.current.set(localId, controller);

      setQueue((prev) => [
        {
          localId,
          fileName: file.name,
          fileSizeBytes: file.size,
          category: chosenCategory,
          stage: "uploading",
          progress: 0,
        },
        ...prev,
      ]);

      let docRecord: ProjectDocument | null = null;

      try {
        // 1. Upload & parse directly via /api/documents/parse (100% free, no Blaze plan needed)
        const parsed = await uploadAndParseFile(
          file,
          (pct) => {
            if (pct < 100) {
              updateQueueItem(localId, { progress: pct });
            } else {
              updateQueueItem(localId, {
                stage: "parsing",
                progress: 100,
                detail: "Extracting text & pages…",
              });
            }
          },
          controller.signal
        );

        if (controller.signal.aborted) {
          throw new DOMException("Upload cancelled", "AbortError");
        }

        // 2. Create Firestore document record
        docRecord = await createDocumentRecord({
          projectId,
          ownerId: user.uid,
          fileName: file.name,
          fileType: file.type || "application/pdf",
          fileURL: "",
          storagePath: "",
          fileSizeBytes: file.size,
          category: chosenCategory,
          status: "parsing",
        });

        onDocumentAdded?.(docRecord);

        // 3. Save chunks to Firestore
        updateQueueItem(localId, {
          stage: "saving",
          detail: `Saving ${parsed.chunkCount ?? 0} chunks…`,
        });

        const chunks = parsed.chunks ?? [];
        if (chunks.length > 0) {
          await saveDocumentChunks(projectId, docRecord.id, user.uid, chunks);
        }

        const extractedAt = new Date();
        await updateDocumentRecord(docRecord.id, {
          status: "ready",
          pageCount: parsed.pageCount ?? 1,
          chunkCount: chunks.length,
          extractedAt,
        });

        const updatedDoc: ProjectDocument = {
          ...docRecord,
          status: "ready",
          pageCount: parsed.pageCount ?? 1,
          chunkCount: chunks.length,
          extractedAt,
        };
        onDocumentUpdated?.(updatedDoc);

        updateQueueItem(localId, {
          stage: "ready",
          detail: `${parsed.pageCount ?? 1} pages · ${chunks.length} chunks`,
        });
        toast.success(`${file.name} uploaded & parsed (${parsed.pageCount ?? 1} pages)`);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          setQueue((prev) => prev.filter((q) => q.localId !== localId));
          return;
        }
        const message =
          err instanceof Error ? err.message : "Upload or parsing failed";
        updateQueueItem(localId, {
          stage: "error",
          detail: message,
        });
        toast.error(`${file.name}: ${message}`);

        if (docRecord) {
          await updateDocumentRecord(docRecord.id, {
            status: "error",
            errorMessage: message,
          }).catch(() => {});
          onDocumentUpdated?.({
            ...docRecord,
            status: "error",
            errorMessage: message,
          });
        }
      } finally {
        abortMapRef.current.delete(localId);
      }
    },
    [user, projectId, onDocumentAdded, onDocumentUpdated, updateQueueItem]
  );

  const handleFiles = useCallback(
    (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      Array.from(fileList).forEach((file) => {
        const cat =
          defaultCategory === "auto"
            ? inferDocumentCategory(file.name)
            : defaultCategory;
        void processFile(file, cat);
      });
    },
    [defaultCategory, processFile]
  );

  return (
    <div className="space-y-4">
      {/* Category & Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={`relative cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-all duration-200 ${
          isDragging
            ? "border-indigo-500 bg-indigo-500/10 shadow-glow"
            : "border-border bg-surface hover:border-indigo-500/50 hover:bg-surface-2/40"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.kmz,.kml,.csv,.txt,.xlsx,.xls,.dwg,.png,.jpg,.jpeg"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
          className="hidden"
        />

        <div className="mx-auto mb-3 h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-violet-500/20 border border-indigo-500/30 flex items-center justify-center">
          <UploadCloud className="h-6 w-6 text-indigo-400" />
        </div>

        <h3 className="text-sm font-semibold text-foreground">
          Drop DPR PDFs, Schedules, BOQs, or KMZ files here
        </h3>
        <p className="text-xs text-muted mt-1">
          Click to browse or drag & drop multiple files. PDFs are automatically
          parsed and chunked for AI validation.
        </p>

        <div
          className="mt-4 inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="text-[11px] text-muted font-medium">Category:</span>
          <select
            value={defaultCategory}
            onChange={(e) =>
              setDefaultCategory(e.target.value as DocumentCategory | "auto")
            }
            className="bg-transparent text-xs font-medium text-foreground focus:outline-none"
          >
            <option value="auto">Auto-detect from filename</option>
            {(Object.keys(CATEGORY_LABELS) as DocumentCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Active upload queue */}
      <AnimatePresence>
        {queue.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="space-y-2"
          >
            {queue.map((item) => (
              <div
                key={item.localId}
                className="flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3"
              >
                <FileText className="h-4 w-4 text-indigo-400 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {item.fileName}
                    </p>
                    <span className="text-[11px] text-muted shrink-0">
                      {formatBytes(item.fileSizeBytes)}
                    </span>
                  </div>

                  {item.stage === "uploading" && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 rounded-full bg-surface-2 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-200"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                      <span className="text-[11px] text-indigo-400 font-medium">
                        {item.progress}%
                      </span>
                    </div>
                  )}

                  {item.stage !== "uploading" && (
                    <p
                      className={`text-[11px] mt-0.5 ${
                        item.stage === "error"
                          ? "text-red-400"
                          : item.stage === "ready"
                          ? "text-emerald-400"
                          : "text-indigo-400"
                      }`}
                    >
                      {item.detail}
                    </p>
                  )}
                </div>

                <div className="shrink-0">
                  {(item.stage === "uploading" ||
                    item.stage === "parsing" ||
                    item.stage === "saving") && (
                    <Loader2 className="h-4 w-4 text-indigo-400 animate-spin" />
                  )}
                  {item.stage === "ready" && (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  )}
                  {item.stage === "error" && (
                    <AlertCircle className="h-4 w-4 text-red-400" />
                  )}
                </div>

                {(item.stage === "uploading" ||
                  item.stage === "parsing" ||
                  item.stage === "saving") && (
                  <button
                    type="button"
                    onClick={() => {
                      abortMapRef.current.get(item.localId)?.abort();
                      setQueue((prev) =>
                        prev.filter((q) => q.localId !== item.localId)
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border text-[11px] font-medium text-muted hover:text-red-400 hover:border-red-500/30 hover:bg-red-500/10 transition-colors"
                    title="Cancel upload"
                  >
                    <X className="h-3 w-3" />
                    Cancel
                  </button>
                )}

                {(item.stage === "ready" || item.stage === "error") && (
                  <button
                    type="button"
                    onClick={() =>
                      setQueue((prev) =>
                        prev.filter((q) => q.localId !== item.localId)
                      )
                    }
                    className="p-1 rounded text-muted hover:text-foreground"
                    aria-label="Dismiss"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
