"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  Route,
  Sparkles,
  FileBarChart2,
} from "lucide-react";
import { APPLE_SPRING, SpotlightCard } from "@/components/ui/MotionPrimitives";
import type { Observation, Project } from "@/lib/types";

interface CorridorTelemetryCardProps {
  project: Project | null;
  observations: Observation[];
}

const CHAINAGE_POINTS = [
  { km: "Km 116", label: "Netrang Start", score: 92, issues: 0 },
  { km: "Km 128", label: "Vankal Bypass", score: 78, issues: 1 },
  { km: "Km 140", label: "Major Bridge", score: 64, issues: 2 },
  { km: "Km 152", label: "Ghat Section", score: 74, issues: 1 },
  { km: "Km 164", label: "Sagbara Approach", score: 86, issues: 0 },
  { km: "Km 172", label: "MH Border", score: 88, issues: 0 },
];

export function CorridorTelemetryCard({
  project,
  observations,
}: CorridorTelemetryCardProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(2);

  const points = useMemo(() => {
    const baseScore = project?.consistencyScore || 76;
    const critCount = observations.filter((o) => o.severity === "critical").length;
    return CHAINAGE_POINTS.map((pt, i) => {
      const adj = i === 2 && critCount > 0 ? Math.max(48, baseScore - 14) : pt.score;
      return { ...pt, score: adj };
    });
  }, [project, observations]);

  const width = 460;
  const height = 140;
  const padX = 18;
  const padY = 18;

  const coords = points.map((p, i) => {
    const x = padX + (i / (points.length - 1)) * (width - padX * 2);
    const y =
      padY + ((100 - p.score) / 60) * (height - padY * 2);
    return { x, y, ...p };
  });

  // Smooth cubic bezier path
  const linePath = coords.reduce((acc, pt, i, arr) => {
    if (i === 0) return `M ${pt.x},${pt.y}`;
    const prev = arr[i - 1];
    const cx = (prev.x + pt.x) / 2;
    return `${acc} C ${cx},${prev.y} ${cx},${pt.y} ${pt.x},${pt.y}`;
  }, "");

  const areaPath = `${linePath} L ${coords[coords.length - 1].x},${height} L ${coords[0].x},${height} Z`;
  const activePt = hoveredIdx !== null ? coords[hoveredIdx] : coords[2];

  return (
    <SpotlightCard className="p-5 flex flex-col justify-between h-full">
      <div className="relative z-10 space-y-4">
        {/* Top bar */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-primary/10 text-primary border border-primary/20">
                <Route className="h-3 w-3" />
                {project?.highwayCode || "NH-753B"}
              </span>
              <span className="text-[11px] font-mono text-muted">
                Chainage Compliance Profile
              </span>
            </div>
            <h2 className="font-display text-base font-bold text-foreground truncate">
              {project?.name || "Active Corridor Telemetry"}
            </h2>
          </div>

          {project && (
            <Link
              href={`/projects/${project.id}`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-border bg-surface-2/70 hover:bg-surface-2 text-xs font-semibold text-foreground transition-colors shrink-0"
            >
              Workspace
              <ArrowUpRight className="h-3.5 w-3.5 text-muted" />
            </Link>
          )}
        </div>

        {/* Interactive Spline Area Chart */}
        <div className="relative rounded-2xl bg-surface-2/55 border border-border/70 p-3.5">
          {/* Active Point Callout */}
          <div className="flex items-center justify-between text-xs mb-2">
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold text-foreground">
                {activePt.km}
              </span>
              <span className="text-muted">· {activePt.label}</span>
            </div>
            <span className="font-mono font-bold tabular-nums text-primary">
              {activePt.score}% IRC Index
            </span>
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-36 overflow-visible"
          >
            <defs>
              <linearGradient id="corridorArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity="0.24" />
                <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal subtle grid lines */}
            {[28, 70, 112].map((yLine) => (
              <line
                key={yLine}
                x1={padX}
                y1={yLine}
                x2={width - padX}
                y2={yLine}
                stroke="currentColor"
                strokeDasharray="3 4"
                className="text-border"
              />
            ))}

            {/* Area & Line */}
            <path d={areaPath} fill="url(#corridorArea)" />
            <motion.path
              d={linePath}
              fill="none"
              stroke="rgb(var(--primary))"
              strokeWidth="2.5"
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            />

            {/* Vertical guide on active */}
            <line
              x1={activePt.x}
              y1={activePt.y}
              x2={activePt.x}
              y2={height - 6}
              stroke="rgb(var(--primary))"
              strokeOpacity="0.35"
              strokeDasharray="2 3"
            />

            {/* Interactive Nodes */}
            {coords.map((pt, idx) => {
              const isActive = idx === (hoveredIdx ?? 2);
              return (
                <g
                  key={pt.km}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  className="cursor-pointer"
                >
                  <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isActive ? 5.5 : 3.5}
                    fill={isActive ? "rgb(var(--primary))" : "rgb(var(--surface))"}
                    stroke="rgb(var(--primary))"
                    strokeWidth="2.5"
                  />
                </g>
              );
            })}
          </svg>

          {/* X-axis chainage labels */}
          <div className="flex items-center justify-between px-1 mt-1 text-[10px] font-mono text-muted-foreground">
            {coords.map((pt, idx) => (
              <button
                key={pt.km}
                type="button"
                onClick={() => setHoveredIdx(idx)}
                className={`transition-colors cursor-pointer ${
                  idx === (hoveredIdx ?? 2)
                    ? "text-primary font-semibold"
                    : "hover:text-foreground"
                }`}
              >
                {pt.km}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Featured Action Strip */}
      <div className="relative z-10 mt-4 pt-3.5 border-t border-border/70 flex flex-wrap items-center justify-between gap-2">
        <Link
          href={project ? `/projects/${project.id}/validation` : "/validation"}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold shadow-subtle hover:bg-primary-hover transition-colors"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Run Live Validation
        </Link>

        <Link
          href={project ? `/reports?projectId=${project.id}` : "/reports"}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-surface hover:bg-surface-2 text-xs font-semibold text-foreground transition-colors"
        >
          <FileBarChart2 className="h-3.5 w-3.5 text-primary" />
          NHAI Audit Report
        </Link>
      </div>
    </SpotlightCard>
  );
}
