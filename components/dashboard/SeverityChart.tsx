"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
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
  ringClass: string;
}> = [
  {
    key: "critical",
    label: "Critical",
    color: "#DC2626",
    dotClass: "bg-red-600 dark:bg-red-500",
    ringClass: "border-red-500/40 bg-red-500/10",
  },
  {
    key: "major",
    label: "Major",
    color: "#EA580C",
    dotClass: "bg-orange-600 dark:bg-orange-500",
    ringClass: "border-orange-500/40 bg-orange-500/10",
  },
  {
    key: "minor",
    label: "Minor",
    color: "#CA8A04",
    dotClass: "bg-yellow-600 dark:bg-yellow-500",
    ringClass: "border-yellow-500/40 bg-yellow-500/10",
  },
  {
    key: "advisory",
    label: "Advisory",
    color: "#2563EB",
    dotClass: "bg-blue-600 dark:bg-blue-500",
    ringClass: "border-blue-500/40 bg-blue-500/10",
  },
];

export function SeverityChart({ counts }: SeverityChartProps) {
  const [activeKey, setActiveKey] = useState<Severity | null>(null);

  const total =
    counts.critical + counts.major + counts.minor + counts.advisory;

  const chartData = useMemo(() => {
    const nonZero = SEGMENTS.map((seg) => ({
      ...seg,
      value: counts[seg.key] ?? 0,
    })).filter((s) => s.value > 0);
    return nonZero.length > 0
      ? nonZero
      : [{ key: "advisory" as Severity, label: "No Issues", color: "#334155", dotClass: "", ringClass: "", value: 1 }];
  }, [counts]);

  const activeSegment = activeKey
    ? SEGMENTS.find((s) => s.key === activeKey)
    : null;
  const activeCount = activeKey ? (counts[activeKey] ?? 0) : total;
  const activePct =
    activeKey && total > 0 ? Math.round((activeCount / total) * 100) : null;

  return (
    <SpotlightCard className="p-5 flex flex-col sm:flex-row items-center gap-6">
      {/* Interactive Recharts Donut */}
      <div className="relative h-36 w-36 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={44}
              outerRadius={60}
              paddingAngle={total > 0 ? 3 : 0}
              stroke="none"
              onMouseEnter={(_, idx) => {
                const item = chartData[idx];
                if (item && total > 0) setActiveKey(item.key);
              }}
              onMouseLeave={() => setActiveKey(null)}
            >
              {chartData.map((entry) => (
                <Cell
                  key={entry.key}
                  fill={entry.color}
                  opacity={
                    activeKey && total > 0 && activeKey !== entry.key ? 0.35 : 1
                  }
                  className="transition-opacity duration-150 cursor-pointer"
                />
              ))}
            </Pie>
            {total > 0 && (
              <Tooltip
                contentStyle={{
                  backgroundColor: "rgb(16,18,24)",
                  borderColor: "rgb(34,38,50)",
                  borderRadius: 10,
                  fontSize: 11,
                  color: "#F8FAFC",
                }}
              />
            )}
          </PieChart>
        </ResponsiveContainer>

        {/* Center Live Readout */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-bold text-foreground tabular-nums leading-none">
            <AnimatedNumber value={activeCount} />
          </span>
          <span className="mt-1 text-[9px] font-mono uppercase tracking-wider text-muted">
            {activeSegment
              ? `${activeSegment.label} (${activePct}%)`
              : "FINDINGS"}
          </span>
        </div>
      </div>

      {/* Interactive Breakdown Pills */}
      <div className="flex-1 w-full space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Severity Distribution
          </h3>
          <Link
            href="/validation"
            className="text-[11px] font-mono text-primary hover:underline tabular-nums"
          >
            {total} total →
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {SEGMENTS.map((seg) => {
            const val = counts[seg.key] ?? 0;
            const pct = total > 0 ? Math.round((val / total) * 100) : 0;
            const isActive = activeKey === seg.key;
            return (
              <Link
                key={seg.key}
                href="/validation"
                onMouseEnter={() => setActiveKey(seg.key)}
                onMouseLeave={() => setActiveKey(null)}
                className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition-all cursor-pointer ${
                  isActive
                    ? seg.ringClass
                    : "bg-surface-2/70 border-border/60 hover:border-border"
                }`}
              >
                <span className="inline-flex items-center gap-2 text-muted font-medium">
                  <span className={`h-2 w-2 rounded-full ${seg.dotClass}`} />
                  {seg.label}
                </span>
                <span className="flex items-center gap-1.5 font-semibold text-foreground tabular-nums">
                  <span>{val}</span>
                  <span className="text-[10px] font-mono text-muted-foreground">
                    {pct}%
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </SpotlightCard>
  );
}
