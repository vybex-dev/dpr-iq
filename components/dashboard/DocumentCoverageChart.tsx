"use client";

import { motion } from "framer-motion";
import { CheckCircle2, Circle } from "lucide-react";
import type { DocumentCategory, ProjectDocument } from "@/lib/types";
import { APPLE_SPRING, SpotlightCard } from "@/components/ui/MotionPrimitives";

interface DocumentCoverageChartProps {
  documents: ProjectDocument[];
}

const COVERAGE_CATEGORIES: Array<{ key: DocumentCategory; label: string }> = [
  { key: "dpr", label: "Main DPR Report" },
  { key: "schedule_a", label: "Schedule A (Site)" },
  { key: "schedule_b", label: "Schedule B (Scope)" },
  { key: "schedule_c", label: "Schedule C (Facilities)" },
  { key: "schedule_d", label: "Schedule D (Specs)" },
  { key: "boq", label: "Bill of Quantities" },
  { key: "drawing", label: "Alignment / TCS Drawings" },
];

export function DocumentCoverageChart({
  documents,
}: DocumentCoverageChartProps) {
  const counts = new Map<DocumentCategory, number>();
  for (const d of documents) {
    counts.set(d.category, (counts.get(d.category) ?? 0) + 1);
  }

  const coveredCount = COVERAGE_CATEGORIES.filter(
    (c) => (counts.get(c.key) ?? 0) > 0
  ).length;
  const pct = Math.round((coveredCount / COVERAGE_CATEGORIES.length) * 100);

  return (
    <SpotlightCard className="p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            NHAI Document Coverage
          </h3>
          <p className="text-xs text-muted mt-0.5 tabular-nums">
            {coveredCount} of {COVERAGE_CATEGORIES.length} core DPR categories
            present
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums bg-primary/10 text-primary border border-primary/20">
          {pct}%
        </span>
      </div>

      <div className="space-y-2.5">
        {COVERAGE_CATEGORIES.map((cat, idx) => {
          const count = counts.get(cat.key) ?? 0;
          const present = count > 0;
          return (
            <div key={cat.key} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 text-foreground/90 font-medium">
                  {present ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 text-muted-foreground/50" />
                  )}
                  {cat.label}
                </span>
                <span
                  className={`font-semibold tabular-nums text-[11px] ${
                    present
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-muted-foreground"
                  }`}
                >
                  {present ? `${count} file${count > 1 ? "s" : ""}` : "Missing"}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: present ? "100%" : "0%" }}
                  transition={{ ...APPLE_SPRING, delay: idx * 0.03 }}
                  className="h-full rounded-full bg-primary"
                />
              </div>
            </div>
          );
        })}
      </div>
    </SpotlightCard>
  );
}
