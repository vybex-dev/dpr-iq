"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronDown,
  FileText,
  BookOpen,
  Lightbulb,
  CheckCircle2,
  XCircle,
  Pencil,
  RotateCcw,
  ExternalLink,
  UserCheck,
} from "lucide-react";
import { SeverityBadge } from "./SeverityBadge";
import {
  APPLE_SPRING,
  APPLE_SHEET_SPRING,
  SpotlightCard,
} from "@/components/ui/MotionPrimitives";
import type { CheckType, ObservationStatus, Severity } from "@/lib/types";

export interface ObservationItem {
  id?: string;
  checkType: CheckType;
  severity: Severity;
  title: string;
  description: string;
  sourceDoc: string;
  sourcePage?: string;
  extractedValue?: string;
  requiredValue?: string;
  codeReference?: string;
  suggestedAction?: string;
  evidenceQuote?: string;
  confidence?: number;
  reviewerName?: string;
  reviewedAt?: Date;
  reviewNote?: string;
  status?: ObservationStatus;
}

export interface OfficerReviewPayload {
  status: ObservationStatus;
  reviewNote?: string;
  title?: string;
  description?: string;
  severity?: Severity;
  suggestedAction?: string;
}

interface ObservationCardProps {
  observation: ObservationItem;
  index?: number;
  onStatusChange?: (id: string, status: ObservationStatus) => void;
  onReview?: (id: string, review: OfficerReviewPayload) => Promise<void> | void;
  onJumpToSource?: (observation: ObservationItem) => void;
}

const CHECK_LABELS: Record<CheckType, string> = {
  technical: "Technical / IRC",
  schedule: "Schedule Cross-Check",
  completeness: "Completeness",
  consistency: "Consistency",
  quantity: "Quantity / BOQ",
};

export function ObservationCard({
  observation,
  index = 0,
  onStatusChange,
  onReview,
  onJumpToSource,
}: ObservationCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(observation.title);
  const [editDesc, setEditDesc] = useState(observation.description);
  const [editSeverity, setEditSeverity] = useState<Severity>(observation.severity);
  const [editAction, setEditAction] = useState(observation.suggestedAction ?? "");
  const [editNote, setEditNote] = useState(observation.reviewNote ?? "");
  const [saving, setSaving] = useState(false);

  const status = observation.status ?? "open";
  const isAccepted = status === "accepted" || status === "resolved";
  const isRejected = status === "rejected" || status === "waived";

  const handleAction = async (payload: OfficerReviewPayload) => {
    if (!observation.id) return;
    setSaving(true);
    try {
      if (onReview) {
        await onReview(observation.id, payload);
      } else if (onStatusChange) {
        onStatusChange(observation.id, payload.status);
      }
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SpotlightCard
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...APPLE_SPRING, delay: Math.min(index * 0.025, 0.25) }}
      className={
        isAccepted
          ? "border-emerald-500/25 opacity-90"
          : isRejected
          ? "opacity-60"
          : status === "edited"
          ? "border-primary/30"
          : ""
      }
    >
      <div className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={observation.severity} />
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-surface-2 text-muted border border-border/70">
              {CHECK_LABELS[observation.checkType] ?? observation.checkType}
            </span>
            {typeof observation.confidence === "number" && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-surface-2 text-foreground/80 border border-border/70">
                {Math.round(observation.confidence)}% conf
              </span>
            )}
            {status !== "open" && (
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider ${
                  isAccepted
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : status === "edited"
                    ? "bg-primary/10 text-primary"
                    : "bg-red-500/10 text-red-600 dark:text-red-400"
                }`}
              >
                {status}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-muted">
            <FileText className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="font-medium text-foreground/85">
              {observation.sourceDoc}
            </span>
            {observation.sourcePage && (
              <span className="font-mono text-muted-foreground">
                · {observation.sourcePage}
              </span>
            )}
          </div>
        </div>

        <h3 className="font-display text-sm font-semibold text-foreground mt-3">
          {observation.title}
        </h3>
        <p className="text-xs text-muted mt-1 leading-relaxed">
          {observation.description}
        </p>

        {observation.reviewerName && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-muted">
            <UserCheck className="h-3.5 w-3.5 text-primary" />
            <span>
              Reviewed by{" "}
              <strong className="text-foreground">{observation.reviewerName}</strong>
            </span>
            {observation.reviewedAt && (
              <span className="font-mono text-[10px]">
                ·{" "}
                {new Date(observation.reviewedAt).toLocaleString("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </span>
            )}
            {observation.reviewNote && (
              <span className="italic text-foreground/80">
                — “{observation.reviewNote}”
              </span>
            )}
          </div>
        )}

        {editing && (
          <div className="mt-3 rounded-xl border border-border bg-surface-2/60 p-3.5 space-y-2.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Observation title"
                className="sm:col-span-3 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              <select
                value={editSeverity}
                onChange={(e) => setEditSeverity(e.target.value as Severity)}
                className="rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                <option value="critical">Critical</option>
                <option value="major">Major</option>
                <option value="minor">Minor</option>
                <option value="advisory">Advisory</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              placeholder="Observation description"
              className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <input
              type="text"
              value={editAction}
              onChange={(e) => setEditAction(e.target.value)}
              placeholder="Suggested engineering action"
              className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <input
              type="text"
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
              placeholder="Officer review note (optional)"
              className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-2.5 py-1 rounded-lg border border-border text-[11px] font-medium text-muted hover:text-foreground cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || !editTitle.trim()}
                onClick={() =>
                  void handleAction({
                    status: "edited",
                    title: editTitle.trim(),
                    description: editDesc.trim(),
                    severity: editSeverity,
                    suggestedAction: editAction.trim(),
                    reviewNote: editNote.trim() || undefined,
                  })
                }
                className="px-3 py-1 rounded-lg bg-primary text-white text-[11px] font-semibold hover:bg-primary-hover disabled:opacity-50 cursor-pointer"
              >
                {saving ? "Saving…" : "Save Edit"}
              </button>
            </div>
          </div>
        )}

        {/* Footer actions */}
        <div className="mt-4 pt-3 border-t border-border/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              transition={APPLE_SPRING}
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-primary-hover transition-colors cursor-pointer"
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  expanded ? "rotate-180" : ""
                }`}
              />
              {expanded ? "Hide Evidence & Action" : "View Evidence & Action"}
            </motion.button>

            {onJumpToSource && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                transition={APPLE_SPRING}
                onClick={() => onJumpToSource(observation)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-foreground/80 hover:text-primary transition-colors cursor-pointer"
              >
                <ExternalLink className="h-3 w-3 text-primary" />
                Jump to source
              </motion.button>
            )}
          </div>

          {observation.id && (onReview || onStatusChange) && (
            <div className="flex items-center gap-1.5">
              {!isAccepted && (
                <motion.button
                  type="button"
                  disabled={saving}
                  whileTap={{ scale: 0.96 }}
                  transition={APPLE_SPRING}
                  onClick={() => void handleAction({ status: "accepted" })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  Accept
                </motion.button>
              )}

              {!isRejected && (
                <motion.button
                  type="button"
                  disabled={saving}
                  whileTap={{ scale: 0.96 }}
                  transition={APPLE_SPRING}
                  onClick={() => void handleAction({ status: "rejected" })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-red-500/25 bg-red-500/5 text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <XCircle className="h-3 w-3" />
                  Reject
                </motion.button>
              )}

              <motion.button
                type="button"
                disabled={saving}
                whileTap={{ scale: 0.96 }}
                transition={APPLE_SPRING}
                onClick={() => setEditing((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-border text-muted hover:text-foreground transition-colors cursor-pointer disabled:opacity-50"
              >
                <Pencil className="h-3 w-3" />
                Edit
              </motion.button>

              {status !== "open" && (
                <motion.button
                  type="button"
                  disabled={saving}
                  whileTap={{ scale: 0.96 }}
                  transition={APPLE_SPRING}
                  onClick={() => void handleAction({ status: "open" })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-border text-muted hover:text-foreground transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reopen
                </motion.button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Expandable Evidence */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={APPLE_SHEET_SPRING}
            className="overflow-hidden border-t border-border bg-surface-2/40"
          >
            <div className="p-5 space-y-3 text-xs">
              {(observation.extractedValue || observation.requiredValue) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-red-600 dark:text-red-400 mb-1">
                      Extracted / Found Value
                    </p>
                    <p className="text-foreground font-mono text-xs">
                      {observation.extractedValue || "—"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-1">
                      Required / Reference Value
                    </p>
                    <p className="text-foreground font-mono text-xs">
                      {observation.requiredValue || "—"}
                    </p>
                  </div>
                </div>
              )}

              {observation.codeReference && (
                <div className="flex items-start gap-2 text-muted pt-1">
                  <BookOpen className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-foreground">Code Reference:</strong>{" "}
                    <span className="font-mono text-[11px]">
                      {observation.codeReference}
                    </span>
                  </span>
                </div>
              )}

              {observation.suggestedAction && (
                <div className="flex items-start gap-2.5 rounded-xl border border-primary/20 bg-primary/5 p-3.5">
                  <Lightbulb className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-primary mb-0.5">
                      Recommended Action
                    </p>
                    <p className="text-foreground/90 leading-relaxed">
                      {observation.suggestedAction}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </SpotlightCard>
  );
}
