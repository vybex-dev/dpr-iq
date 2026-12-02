"use client";

import { authFetch, getAuthHeaders } from "@/lib/firebase/authFetch";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Highlighter,
  Lightbulb,
  Loader2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { SeverityBadge } from "./SeverityBadge";
import type { ObservationItem } from "./ObservationCard";
import { getDocumentChunks } from "@/lib/firebase/firestore";
import { auth } from "@/lib/firebase/config";
import type { ProjectDocument } from "@/lib/types";

interface EvidenceModalProps {
  observation: ObservationItem;
  sourceDocument?: ProjectDocument;
  onClose: () => void;
}

interface HighlightBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function parsePageNumber(raw?: string): number {
  if (!raw) return 1;
  const m = raw.match(/(\d+)/);
  const n = m ? Number(m[1]) : 1;
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

function buildSearchTerms(obs: ObservationItem): string[] {
  const terms: string[] = [];
  if (obs.extractedValue) {
    terms.push(obs.extractedValue.toLowerCase());
    for (const part of obs.extractedValue.split(/[\s,;/]+/)) {
      if (part.length >= 3) terms.push(part.toLowerCase());
    }
  }
  if (obs.codeReference) {
    terms.push(obs.codeReference.toLowerCase());
  }
  const chainageMatch = `${obs.title} ${obs.description}`.match(
    /\d{2,4}\+\d{2,3}/g
  );
  if (chainageMatch) {
    for (const c of chainageMatch) terms.push(c.toLowerCase());
  }
  return Array.from(new Set(terms)).filter((t) => t.length >= 2);
}

function highlightText(text: string, terms: string[]): React.ReactNode {
  const usable = terms
    .filter((t) => t.length >= 3)
    .sort((a, b) => b.length - a.length)
    .slice(0, 12)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (usable.length === 0) return text;
  const re = new RegExp(`(${usable.join("|")})`, "gi");
  return text.split(re).map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded bg-yellow-300/60 px-0.5 text-foreground">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export function EvidenceModal({
  observation,
  sourceDocument,
  onClose,
}: EvidenceModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const initialPage = useMemo(
    () => parsePageNumber(observation.sourcePage),
    [observation.sourcePage]
  );

  const [pageNum, setPageNum] = useState(initialPage);
  const [numPages, setNumPages] = useState<number>(0);
  const [scale, setScale] = useState(1.15);
  const [loadingPdf, setLoadingPdf] = useState(true);
  const [pdfError, setPdfError] = useState<string | null>(null);
  // When the source PDF is not available, fall back to the page text stored at parse time.
  const [pageText, setPageText] = useState<string | null>(null);
  const [highlightBoxes, setHighlightBoxes] = useState<HighlightBox[]>([]);
  const [matchedLines, setMatchedLines] = useState<string[]>([]);
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>({
    w: 0,
    h: 0,
  });

  const searchTerms = useMemo(
    () => buildSearchTerms(observation),
    [observation]
  );

  const localFallbackUrl = useMemo(
    () =>
      `/api/documents/pdf?fileName=${encodeURIComponent(observation.sourceDoc)}`,
    [observation.sourceDoc]
  );

  const jumpUrl = useMemo(() => {
    const base =
      sourceDocument?.fileURL && sourceDocument.fileURL.startsWith("http")
        ? sourceDocument.fileURL
        : localFallbackUrl;
    return `${base}#page=${pageNum}`;
  }, [sourceDocument?.fileURL, localFallbackUrl, pageNum]);

  // Local PDFs come from an authenticated API route, so a plain link would be rejected:
  // fetch with the user's token and open the blob instead.
  const openSource = useCallback(
    async (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!jumpUrl.startsWith("/api/")) return;
      e.preventDefault();
      try {
        const res = await authFetch(jumpUrl.split("#")[0]);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blobUrl = URL.createObjectURL(await res.blob());
        window.open(`${blobUrl}#page=${pageNum}`, "_blank", "noopener");
      } catch {
        setPdfError("Unable to open the source PDF.");
      }
    },
    [jumpUrl, pageNum]
  );

  useEffect(() => {
    if (!pdfError || !sourceDocument?.id) {
      setPageText(null);
      return;
    }
    let cancelled = false;
    (async () => {
      await auth.authStateReady?.();
      // Firestore rules only allow listing chunks filtered by the owner's uid.
      const uid = auth.currentUser?.uid ?? sourceDocument.ownerId;
      return getDocumentChunks(sourceDocument.id, uid);
    })()
      .then((chunks) => {
        if (cancelled) return;
        const onPage = chunks.filter((c) => c.pageNumber === pageNum);
        const text = (onPage.length ? onPage : chunks.length === 1 ? chunks : [])
          .sort((a, b) => a.chunkIndex - b.chunkIndex)
          .map((c) => c.text)
          .join("\n");
        setPageText(text || null);
      })
      .catch(() => {
        if (!cancelled) setPageText(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pdfError, sourceDocument?.id, pageNum]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Render PDF page using pdfjs-dist
  useEffect(() => {
    let cancelled = false;
    setLoadingPdf(true);
    setPdfError(null);
    setHighlightBoxes([]);
    setMatchedLines([]);

    (async () => {
      try {
        const pdfjsLib = await import("pdfjs-dist");
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const primaryUrl =
          sourceDocument?.fileURL && sourceDocument.fileURL.startsWith("http")
            ? sourceDocument.fileURL
            : localFallbackUrl;

        // The local fallback is an authenticated API route; remote storage URLs are not sent our token.
        const authHeaders = await getAuthHeaders();
        let pdfDoc;
        try {
          pdfDoc = await pdfjsLib.getDocument(
            primaryUrl === localFallbackUrl
              ? { url: primaryUrl, httpHeaders: authHeaders }
              : { url: primaryUrl }
          ).promise;
        } catch {
          if (primaryUrl !== localFallbackUrl) {
            pdfDoc = await pdfjsLib.getDocument({
              url: localFallbackUrl,
              httpHeaders: authHeaders,
            }).promise;
          } else {
            throw new Error("Unable to load source PDF binary.");
          }
        }

        if (cancelled) return;
        setNumPages(pdfDoc.numPages);

        const targetPage = Math.min(Math.max(1, pageNum), pdfDoc.numPages);
        const page = await pdfDoc.getPage(targetPage);
        if (cancelled) return;

        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        setCanvasSize({ w: viewport.width, h: viewport.height });

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;

        // Extract text items and highlight matching evidence paragraphs/cells
        const textContent = await page.getTextContent();
        const boxes: HighlightBox[] = [];
        const snippets: string[] = [];

        for (const item of textContent.items) {
          if (!("str" in item) || !item.str.trim()) continue;
          const strLower = item.str.toLowerCase();
          const matched = searchTerms.some((t) => strLower.includes(t));
          if (matched) {
            snippets.push(item.str.trim());
            // Transform PDF text coordinates to viewport coordinates
            const tx = pdfjsLib.Util.transform(
              viewport.transform,
              item.transform
            );
            const fontHeight = Math.hypot(tx[2], tx[3]) || 12;
            const x = tx[4];
            const y = tx[5] - fontHeight;
            const w = (item.width || 40) * scale;
            boxes.push({
              x,
              y,
              w: Math.max(w, 24),
              h: fontHeight * 1.25,
            });
          }
        }

        if (!cancelled) {
          setHighlightBoxes(boxes);
          setMatchedLines(Array.from(new Set(snippets)).slice(0, 6));
        }
      } catch (err) {
        if (!cancelled) {
          setPdfError(
            err instanceof Error
              ? err.message
              : "Could not render PDF page inline."
          );
        }
      } finally {
        if (!cancelled) setLoadingPdf(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sourceDocument?.fileURL, localFallbackUrl, pageNum, scale, searchTerms]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="evidence-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl h-[88vh] rounded-2xl border border-border bg-surface shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="h-4 w-4 text-primary shrink-0" />
            <h2
              id="evidence-modal-title"
              className="font-display text-sm font-semibold text-foreground truncate"
            >
              Evidence Deep-Link — {observation.sourceDoc} (Page {pageNum})
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={jumpUrl}
              onClick={openSource}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Jump to source
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close evidence viewer"
              className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-foreground transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Side-by-Side Body */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-5 overflow-hidden">
          {/* Left Pane: Observation Details (2 cols) */}
          <div className="lg:col-span-2 border-b lg:border-b-0 lg:border-r border-border p-5 overflow-y-auto space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={observation.severity} />
              <span className="rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-muted">
                {observation.checkType}
              </span>
            </div>

            <div>
              <h3 className="font-display text-base font-semibold text-foreground">
                {observation.title}
              </h3>
              <p className="mt-1.5 text-xs text-muted leading-relaxed">
                {observation.description}
              </p>
            </div>

            {(observation.extractedValue || observation.requiredValue) && (
              <div className="grid grid-cols-1 gap-2.5">
                <div className="rounded-xl border border-red-500/25 bg-red-500/5 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-red-400">
                    Extracted Value (Source)
                  </p>
                  <p className="mt-1 font-mono text-xs text-foreground">
                    {observation.extractedValue ?? "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-500">
                    Required / Standard Value
                  </p>
                  <p className="mt-1 font-mono text-xs text-foreground">
                    {observation.requiredValue ?? "—"}
                  </p>
                </div>
              </div>
            )}

            {observation.codeReference && (
              <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-2/60 p-3 text-xs">
                <BookOpen className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-foreground">
                    IRC / Standard Reference:
                  </span>{" "}
                  <span className="text-muted">{observation.codeReference}</span>
                </div>
              </div>
            )}

            {observation.suggestedAction && (
              <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-2/60 p-3 text-xs">
                <Lightbulb className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-foreground">
                    Suggested Action:
                  </span>{" "}
                  <span className="text-muted">
                    {observation.suggestedAction}
                  </span>
                </div>
              </div>
            )}

            {matchedLines.length > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-1.5">
                <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-500">
                  <Highlighter className="h-3.5 w-3.5" />
                  Highlighted Matches on Page {pageNum}
                </p>
                <div className="space-y-1">
                  {matchedLines.map((line, i) => (
                    <p
                      key={i}
                      className="rounded bg-amber-400/20 px-2 py-1 font-mono text-[11px] text-foreground"
                    >
                      {line}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Pane: Inline pdfjs-dist PDF Page Viewer (3 cols) */}
          <div className="lg:col-span-3 flex flex-col bg-surface-2/50 overflow-hidden">
            {/* PDF Toolbar */}
            <div className="flex items-center justify-between border-b border-border bg-surface px-4 py-2 shrink-0">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={pageNum <= 1}
                  onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-border bg-surface-2 p-1.5 text-muted hover:text-foreground disabled:opacity-40 cursor-pointer"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="px-2 font-mono text-xs text-foreground">
                  Page {pageNum}
                  {numPages > 0 ? ` / ${numPages}` : ""}
                </span>
                <button
                  type="button"
                  disabled={numPages > 0 && pageNum >= numPages}
                  onClick={() =>
                    setPageNum((p) => (numPages ? Math.min(numPages, p + 1) : p + 1))
                  }
                  className="rounded-lg border border-border bg-surface-2 p-1.5 text-muted hover:text-foreground disabled:opacity-40 cursor-pointer"
                  aria-label="Next page"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setScale((s) => Math.max(0.7, Number((s - 0.15).toFixed(2))))}
                  className="rounded-lg border border-border bg-surface-2 p-1.5 text-muted hover:text-foreground cursor-pointer"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="font-mono text-[11px] text-muted w-11 text-center">
                  {Math.round(scale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
                  className="rounded-lg border border-border bg-surface-2 p-1.5 text-muted hover:text-foreground cursor-pointer"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Canvas Container */}
            <div className="flex-1 overflow-auto p-4 flex justify-center items-start">
              {loadingPdf && (
                <div className="flex items-center gap-2 py-16 text-xs text-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Rendering PDF page {pageNum}…
                </div>
              )}

              {pdfError && !loadingPdf && (
                <div className="w-full max-w-2xl rounded-xl border border-border bg-surface p-6 space-y-3 my-4">
                  <p className="text-xs text-muted text-center">
                    {pdfError}{" "}
                    {pageText
                      ? "Showing the page text stored when the document was parsed."
                      : "The original PDF is not stored on this server."}
                  </p>
                  {pageText && (
                    <pre className="max-h-[55vh] overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-surface-2 p-3 text-[11px] leading-relaxed text-foreground">
                      {highlightText(pageText, searchTerms)}
                    </pre>
                  )}
                  <div className="text-center">
                  <a
                    href={jumpUrl}
                    onClick={openSource}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open PDF in New Tab
                  </a>
                  </div>
                </div>
              )}

              <div
                className={`relative shadow-xl border border-border bg-white ${
                  loadingPdf || pdfError ? "hidden" : "block"
                }`}
                style={{ width: canvasSize.w || "auto", height: canvasSize.h || "auto" }}
              >
                <canvas ref={canvasRef} className="block" />
                {/* Highlight Overlay Boxes */}
                {highlightBoxes.map((box, idx) => (
                  <div
                    key={idx}
                    style={{
                      left: box.x,
                      top: box.y,
                      width: box.w,
                      height: box.h,
                    }}
                    className="pointer-events-none absolute rounded-sm bg-amber-400/35 ring-2 ring-amber-500/70"
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
