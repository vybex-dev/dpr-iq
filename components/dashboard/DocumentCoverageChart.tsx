"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CheckCircle2, Circle, Upload } from "lucide-react";
import type { DocumentCategory, ProjectDocument } from "@/lib/types";
import { SpotlightCard } from "@/components/ui/MotionPrimitives";

interface DocumentCoverageChartProps {
  documents: ProjectDocument[];
}

const COVERAGE_CATEGORIES: Array<{
  key: DocumentCategory;
  short: string;
  label: string;
}> = [
  { key: "dpr", short: "DPR", label: "Main DPR Report" },
  { key: "schedule_a", short: "Sch A", label: "Schedule A (Site)" },
  { key: "schedule_b", short: "Sch B", label: "Schedule B (Scope)" },
  { key: "schedule_c", short: "Sch C", label: "Schedule C (Facilities)" },
  { key: "schedule_d", short: "Sch D", label: "Schedule D (Specs)" },
  { key: "boq", short: "BOQ", label: "Bill of Quantities" },
  { key: "drawing", short: "Draw", label: "Alignment / TCS Drawings" },
];

export function DocumentCoverageChart({
  documents,
}: DocumentCoverageChartProps) {
  const categoryStats = useMemo(() => {
    return COVERAGE_CATEGORIES.map((cat) => {
      const docs = documents.filter((d) => d.category === cat.key);
      const extracted = docs.filter((d) => d.status === "extracted").length;
      const ready = docs.length - extracted;
      const pages = docs.reduce((acc, d) => acc + (d.pageCount ?? 0), 0);
      return {
        ...cat,
        total: docs.length,
        extracted,
        ready,
        pages,
      };
    });
  }, [documents]);

  const coveredCount = categoryStats.filter((c) => c.total > 0).length;
  const pct = Math.round((coveredCount / COVERAGE_CATEGORIES.length) * 100);
  const totalPages = categoryStats.reduce((acc, c) => acc + c.pages, 0);

  return (
    <SpotlightCard className="p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            NHAI Document Coverage
          </h3>
          <p className="text-xs text-muted mt-0.5 tabular-nums">
            {coveredCount} of {COVERAGE_CATEGORIES.length} core categories ·{" "}
            {totalPages} pages indexed
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums bg-primary/10 text-primary border border-primary/20">
          {pct}%
        </span>
      </div>

      {/* Proportional Recharts Stacked Bar (Extracted vs Parsed/Ready) */}
      <div className="h-[118px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={categoryStats}
            margin={{ top: 4, right: 4, left: -24, bottom: 0 }}
          >
            <XAxis
              dataKey="short"
              tick={{ fontSize: 10, fill: "#94A3B8" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 10, fill: "#94A3B8" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: "rgba(148,163,184,0.08)" }}
              contentStyle={{
                backgroundColor: "rgb(16,18,24)",
                borderColor: "rgb(34,38,50)",
                borderRadius: 10,
                fontSize: 11,
                color: "#F8FAFC",
              }}
            />
            <Bar
              dataKey="extracted"
              name="AI Extracted"
              stackId="docs"
              fill="#2563EB"
              radius={[0, 0, 0, 0]}
            />
            <Bar
              dataKey="ready"
              name="Parsed / Ready"
              stackId="docs"
              fill="#60A5FA"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Compact Category Matrix */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 border-t border-border/60">
        {categoryStats.map((cat) => {
          const present = cat.total > 0;
          return (
            <Link
              key={cat.key}
              href="/documents"
              className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs hover:bg-surface-2/80 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 text-foreground/90 font-medium truncate">
                {present ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                ) : (
                  <Circle className="h-3.5 w-3.5 text-muted-foreground/50 shrink-0" />
                )}
                <span className="truncate">{cat.label}</span>
              </span>
              {present ? (
                <span className="font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
                  {cat.total}f · {cat.pages}p
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-500 shrink-0 ml-2">
                  <Upload className="h-2.5 w-2.5" />
                  Missing
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </SpotlightCard>
  );
}
