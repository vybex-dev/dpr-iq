"use client";

import type { Severity } from "@/lib/types";
import { AnimatedNumber, SpotlightCard } from "@/components/ui/MotionPrimitives";

interface SeverityChartProps {
  counts: Record<Severity, number>;
}

const SEGMENTS: Array<{
  key: Severity;
  label: string;
  color: string;
  dotClass: string;
}> = [
  { key: "critical", label: "Critical", color: "#DC2626", dotClass: "bg-red-600 dark:bg-red-500" },
  { key: "major", label: "Major", color: "#EA580C", dotClass: "bg-orange-600 dark:bg-orange-500" },
  { key: "minor", label: "Minor", color: "#CA8A04", dotClass: "bg-yellow-600 dark:bg-yellow-500" },
  { key: "advisory", label: "Advisory", color: "#2563EB", dotClass: "bg-blue-600 dark:bg-blue-500" },
];

export function SeverityChart({ counts }: SeverityChartProps) {
  const total =
    counts.critical + counts.major + counts.minor + counts.advisory;
  const radius = 46;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;

  return (
    <SpotlightCard className="p-5 flex flex-col sm:flex-row items-center gap-6">
      <div className="relative h-32 w-32 shrink-0 flex items-center justify-center">
        <svg className="h-32 w-32 -rotate-90" viewBox="0 0 120 120">
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="11"
            className="text-surface-2"
          />
          {total > 0 &&
            SEGMENTS.map((seg) => {
              const val = counts[seg.key] ?? 0;
              if (val === 0) return null;
              const dash = (val / total) * circumference;
              const offset = -cumulative;
              cumulative += dash;
              return (
                <circle
                  key={seg.key}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="11"
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={offset}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-bold text-foreground tabular-nums">
            <AnimatedNumber value={total} />
          </span>
          <span className="text-[10px] font-mono uppercase tracking-wider text-muted">
            FINDINGS
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Severity Distribution
          </h3>
          <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
            {total} total
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {SEGMENTS.map((seg) => (
            <div
              key={seg.key}
              className="flex items-center justify-between px-3 py-2 rounded-xl bg-surface-2/70 border border-border/60 text-xs"
            >
              <span className="inline-flex items-center gap-2 text-muted font-medium">
                <span className={`h-2 w-2 rounded-full ${seg.dotClass}`} />
                {seg.label}
              </span>
              <span className="font-semibold text-foreground tabular-nums">
                {counts[seg.key] ?? 0}
              </span>
            </div>
          ))}
        </div>
      </div>
    </SpotlightCard>
  );
}
