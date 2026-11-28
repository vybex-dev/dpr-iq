"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronDown,
  FileText,
  BookOpen,
  Lightbulb,
  CheckCircle2,
  ShieldOff,
  RotateCcw,
  ExternalLink,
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
  status?: ObservationStatus;
}

interface ObservationCardProps {
  observation: ObservationItem;
  index?: number;
  onStatusChange?: (id: string, status: ObservationStatus) => void;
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
  onJumpToSource,
}: ObservationCardProps) {
  const [expanded, setExpanded] = useState(false);
  const status = observation.status ?? "open";

  return (
    <SpotlightCard
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...APPLE_SPRING, delay: Math.min(index * 0.025, 0.25) }}
      className={
        status === "resolved"
          ? "border-emerald-500/25 opacity-80"
          : status === "waived"
          ? "opacity-60"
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
            {status !== "open" && (
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider ${
                  status === "resolved"
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : "bg-surface-2 text-muted"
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

          {observation.id && onStatusChange && (
            <div className="flex items-center gap-1.5">
              {status !== "resolved" ? (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={APPLE_SPRING}
                  onClick={() => onStatusChange(observation.id!, "resolved")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  Resolve
                </motion.button>
              ) : (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={APPLE_SPRING}
                  onClick={() => onStatusChange(observation.id!, "open")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-border text-muted hover:text-foreground transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reopen
                </motion.button>
              )}

              {status !== "waived" && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={APPLE_SPRING}
                  onClick={() => onStatusChange(observation.id!, "waived")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-border text-muted hover:text-foreground transition-colors cursor-pointer"
                >
                  <ShieldOff className="h-3 w-3" />
                  Waive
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
