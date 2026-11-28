"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  FileText,
  ExternalLink,
  Loader2,
  Search,
  Layers,
  Sparkles,
  Route,
  Building2,
  Table as TableIcon,
  Calculator,
  Compass,
} from "lucide-react";
import {
  getDocumentChunks,
  getExtractedDataByDocument,
} from "@/lib/firebase/firestore";
import { runDocumentExtraction } from "@/lib/ai/extractClient";
import type {
  DocumentChunk,
  ExtractedDocumentData,
  ProjectDocument,
} from "@/lib/types";

interface DocumentPreviewProps {
  document: ProjectDocument | null;
  onClose: () => void;
  onUpdated?: (doc: ProjectDocument) => void;
}

export function DocumentPreview({
  document,
  onClose,
  onUpdated,
}: DocumentPreviewProps) {
  const [tab, setTab] = useState<"ai" | "chunks">("ai");
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [extracted, setExtracted] = useState<ExtractedDocumentData | null>(null);
  const [loading, setLoading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!document) return;
    let active = true;
    setLoading(true);
    setSearch("");
    setExtractError(null);

    Promise.all([
      getDocumentChunks(document.id, document.ownerId),
      getExtractedDataByDocument(document.id),
    ])
      .then(([c, ex]) => {
        if (!active) return;
        setChunks(c);
        setExtracted(ex);
        setTab(ex ? "ai" : "chunks");
      })
      .catch(() => {
        if (!active) return;
        setChunks([]);
        setExtracted(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [document]);

  const handleExtract = async () => {
    if (!document) return;
    setExtracting(true);
    setExtractError(null);
    try {
      const { updatedDoc, extracted: ex } = await runDocumentExtraction(document);
      setExtracted(ex);
      setTab("ai");
      onUpdated?.(updatedDoc);
    } catch (err) {
      setExtractError(
        err instanceof Error ? err.message : "AI extraction failed"
      );
    } finally {
      setExtracting(false);
    }
  };

  const filtered = search.trim()
    ? chunks.filter((c) =>
        c.text.toLowerCase().includes(search.toLowerCase())
      )
    : chunks;

  return (
    <AnimatePresence>
      {document && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="relative w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-border bg-surface shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-border">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
                  <FileText className="h-4 w-4 text-indigo-400" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-foreground truncate">
                    {document.fileName}
                  </h2>
                  <p className="text-xs text-muted">
                    {document.pageCount ?? 1} pages ·{" "}
                    {document.chunkCount ?? chunks.length} parsed chunks
                    {extracted ? ` · AI (${extracted.provider})` : ""}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExtract}
                  disabled={extracting || loading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white text-xs font-semibold shadow-glow hover:opacity-95 disabled:opacity-60 transition-all"
                >
                  {extracting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {extracting
                    ? "Extracting…"
                    : extracted
                    ? "Re-extract AI"
                    : "Extract with AI"}
                </button>

                {document.fileURL && (
                  <a
                    href={document.fileURL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-foreground hover:bg-surface-2 transition-colors"
                  >
                    Open File
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-muted hover:text-foreground hover:bg-surface-2"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex items-center justify-between gap-4 px-6 py-2.5 border-b border-border bg-surface-2/30">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTab("ai")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    tab === "ai"
                      ? "bg-indigo-500/15 text-indigo-400 border border-indigo-500/30"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  AI Intelligence
                </button>
                <button
                  type="button"
                  onClick={() => setTab("chunks")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    tab === "chunks"
                      ? "bg-indigo-500/15 text-indigo-400 border border-indigo-500/30"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Raw Chunks ({chunks.length})
                </button>
              </div>

              {tab === "chunks" && (
                <div className="relative w-64">
                  <Search className="h-3.5 w-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search chunks…"
                    className="w-full pl-8 pr-3 py-1 rounded-lg border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </div>
              )}
            </div>

            {extractError && (
              <div className="mx-6 mt-4 px-3.5 py-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400">
                {extractError}
              </div>
            )}

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {loading ? (
                <div className="flex flex-col items-center justify-center py-16 text-muted">
                  <Loader2 className="h-6 w-6 animate-spin text-indigo-400 mb-2" />
                  <p className="text-xs">Loading document intelligence…</p>
                </div>
              ) : tab === "ai" ? (
                !extracted ? (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <div className="h-12 w-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center mb-3">
                      <Sparkles className="h-6 w-6 text-indigo-400" />
                    </div>
                    <h3 className="text-sm font-semibold text-foreground">
                      Not yet extracted with AI
                    </h3>
                    <p className="text-xs text-muted mt-1 max-w-sm mb-4">
                      Run Gemini / Groq extraction to pull structured tables,
                      chainage stretches, bridge/culvert inventories, IRC design
                      parameters, and BOQ quantities.
                    </p>
                    <button
                      type="button"
                      onClick={handleExtract}
                      disabled={extracting}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white text-xs font-semibold shadow-glow"
                    >
                      {extracting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Sparkles className="h-4 w-4" />
                      )}
                      {extracting ? "Extracting…" : "Run AI Extraction Now"}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {/* Summary */}
                    <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-4">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-1.5">
                        Executive Summary
                      </h4>
                      <p className="text-xs text-foreground/90 leading-relaxed">
                        {extracted.summary}
                      </p>
                    </div>

                    {/* Chainages */}
                    {extracted.chainages.length > 0 && (
                      <div>
                        <h4 className="flex items-center gap-1.5 text-xs font-bold text-foreground mb-2">
                          <Route className="h-3.5 w-3.5 text-indigo-400" />
                          Chainages ({extracted.chainages.length})
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {extracted.chainages.map((c, i) => (
                            <div
                              key={i}
                              className="rounded-lg border border-border bg-background p-3 text-xs"
                            >
                              <div className="flex items-center justify-between font-semibold text-foreground">
                                <span>
                                  {c.startKm}
                                  {c.endKm ? ` → ${c.endKm}` : ""}
                                </span>
                                <span className="text-[11px] text-muted">
                                  p.{c.pageNumber}
                                </span>
                              </div>
                              <p className="text-muted mt-1">{c.description}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Structures */}
                    {extracted.structures.length > 0 && (
                      <div>
                        <h4 className="flex items-center gap-1.5 text-xs font-bold text-foreground mb-2">
                          <Building2 className="h-3.5 w-3.5 text-blue-400" />
                          Structures ({extracted.structures.length})
                        </h4>
                        <div className="rounded-lg border border-border overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-surface-2 text-muted">
                              <tr>
                                <th className="px-3 py-2 font-medium">Type</th>
                                <th className="px-3 py-2 font-medium">Chainage</th>
                                <th className="px-3 py-2 font-medium">Span / Size</th>
                                <th className="px-3 py-2 font-medium">Proposed Work</th>
                                <th className="px-3 py-2 font-medium">Page</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {extracted.structures.map((s, i) => (
                                <tr key={i}>
                                  <td className="px-3 py-2 font-medium text-foreground">
                                    {s.type}
                                  </td>
                                  <td className="px-3 py-2 text-indigo-400">
                                    {s.chainage}
                                  </td>
                                  <td className="px-3 py-2 text-muted">
                                    {s.spanArrangement || s.width || "—"}
                                  </td>
                                  <td className="px-3 py-2 text-muted">
                                    {s.proposedWork || "—"}
                                  </td>
                                  <td className="px-3 py-2 text-muted">
                                    p.{s.pageNumber}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Design Parameters */}
                    {extracted.designParams.length > 0 && (
                      <div>
                        <h4 className="flex items-center gap-1.5 text-xs font-bold text-foreground mb-2">
                          <Compass className="h-3.5 w-3.5 text-violet-400" />
                          Geometric & Design Parameters ({extracted.designParams.length})
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {extracted.designParams.map((p, i) => (
                            <div
                              key={i}
                              className="rounded-lg border border-border bg-background p-3 text-xs flex items-start justify-between gap-2"
                            >
                              <div>
                                <p className="font-semibold text-foreground">
                                  {p.parameter}
                                </p>
                                <p className="text-indigo-400 font-medium mt-0.5">
                                  {p.value} {p.unit || ""}
                                </p>
                                {p.ircReference && (
                                  <p className="text-[11px] text-muted mt-0.5">
                                    Ref: {p.ircReference}
                                  </p>
                                )}
                              </div>
                              <span className="text-[11px] text-muted shrink-0">
                                p.{p.pageNumber}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Quantities */}
                    {extracted.quantities.length > 0 && (
                      <div>
                        <h4 className="flex items-center gap-1.5 text-xs font-bold text-foreground mb-2">
                          <Calculator className="h-3.5 w-3.5 text-emerald-400" />
                          Quantities & Cost Figures ({extracted.quantities.length})
                        </h4>
                        <div className="rounded-lg border border-border overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-surface-2 text-muted">
                              <tr>
                                <th className="px-3 py-2 font-medium">Description</th>
                                <th className="px-3 py-2 font-medium">Unit</th>
                                <th className="px-3 py-2 font-medium">Qty</th>
                                <th className="px-3 py-2 font-medium">Amount</th>
                                <th className="px-3 py-2 font-medium">Page</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {extracted.quantities.map((q, i) => (
                                <tr key={i}>
                                  <td className="px-3 py-2 text-foreground">
                                    {q.description}
                                  </td>
                                  <td className="px-3 py-2 text-muted">
                                    {q.unit || "—"}
                                  </td>
                                  <td className="px-3 py-2 text-muted">
                                    {q.quantity || "—"}
                                  </td>
                                  <td className="px-3 py-2 font-medium text-emerald-400">
                                    {q.amount || "—"}
                                  </td>
                                  <td className="px-3 py-2 text-muted">
                                    p.{q.pageNumber}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Extracted Tables */}
                    {extracted.tables.length > 0 && (
                      <div className="space-y-3">
                        <h4 className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                          <TableIcon className="h-3.5 w-3.5 text-orange-400" />
                          Extracted Tables ({extracted.tables.length})
                        </h4>
                        {extracted.tables.map((t, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-border overflow-x-auto"
                          >
                            {t.title && (
                              <div className="px-3 py-2 bg-surface-2/60 border-b border-border text-xs font-semibold text-foreground flex justify-between">
                                <span>{t.title}</span>
                                <span className="text-muted font-normal">
                                  p.{t.pageNumber}
                                </span>
                              </div>
                            )}
                            <table className="w-full text-xs text-left">
                              <thead className="bg-surface-2 text-muted">
                                <tr>
                                  {t.headers.map((h, hi) => (
                                    <th key={hi} className="px-3 py-1.5 font-medium">
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border">
                                {t.rows.map((row, ri) => (
                                  <tr key={ri}>
                                    {row.map((cell, ci) => (
                                      <td key={ci} className="px-3 py-1.5 text-foreground/90">
                                        {cell}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              ) : filtered.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center text-muted">
                  <Layers className="h-6 w-6 mb-2 opacity-60" />
                  <p className="text-xs">
                    {search
                      ? "No chunks match your search query."
                      : "No text chunks stored for this document."}
                  </p>
                </div>
              ) : (
                filtered.map((chunk) => (
                  <div
                    key={chunk.id}
                    className="rounded-xl border border-border bg-background p-4"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-500/10 text-indigo-400">
                        Page {chunk.pageNumber}
                      </span>
                      <span className="text-[11px] text-muted">
                        Chunk #{chunk.chunkIndex + 1} · {chunk.charCount} chars
                      </span>
                    </div>
                    <p className="text-xs text-foreground/90 whitespace-pre-wrap leading-relaxed font-mono">
                      {chunk.text}
                    </p>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
