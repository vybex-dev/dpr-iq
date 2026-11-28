"use client";

import { ReactNode, useState } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import {
  AnimatedNumber,
  APPLE_SPRING,
  SpotlightCard,
} from "@/components/ui/MotionPrimitives";

export type MiniVizType = "bars" | "sparkline" | "equalizer" | "dots";

export interface MiniVizDatum {
  label: string;
  value: number;
  tone?: "primary" | "emerald" | "orange" | "red" | "yellow" | "blue";
}

interface StatsCardProps {
  title: string;
  value: string | number;
  suffix?: string;
  change?: {
    value: string;
    direction: "up" | "down" | "neutral";
    label: string;
  };
  icon: ReactNode;
  viz?: MiniVizType;
  vizData?: MiniVizDatum[];
  delay?: number;
}

const TONE_CLASSES: Record<NonNullable<MiniVizDatum["tone"]>, string> = {
  primary: "bg-primary",
  emerald: "bg-emerald-500",
  orange: "bg-orange-500",
  red: "bg-red-500",
  yellow: "bg-yellow-500",
  blue: "bg-blue-500",
};

function MiniViz({
  type,
  data,
}: {
  type: MiniVizType;
  data?: MiniVizDatum[];
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const items: MiniVizDatum[] =
    data && data.length > 0
      ? data
      : [
          { label: "S1", value: 38 },
          { label: "S2", value: 62 },
          { label: "S3", value: 48 },
          { label: "S4", value: 82 },
          { label: "S5", value: 68 },
          { label: "S6", value: 95 },
        ];

  const maxVal = Math.max(1, ...items.map((d) => d.value));

  if (type === "sparkline") {
    const w = 80;
    const h = 36;
    const pad = 4;
    const pts = items.map((d, idx) => {
      const x =
        items.length === 1
          ? w / 2
          : pad + (idx / (items.length - 1)) * (w - pad * 2);
      const y = h - pad - (d.value / maxVal) * (h - pad * 2);
      return { x, y, ...d };
    });

    const linePath = pts
      .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ");
    const areaPath =
      pts.length > 0
        ? `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${h} L${pts[0].x.toFixed(1)},${h} Z`
        : "";
    const lastPt = pts[pts.length - 1];

    return (
      <div className="relative h-10 w-20 shrink-0">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-10 w-20 overflow-visible">
          <defs>
            <linearGradient id="sparkFillDynamic" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity="0.28" />
              <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity="0" />
            </linearGradient>
          </defs>
          {areaPath && <path d={areaPath} fill="url(#sparkFillDynamic)" />}
          {linePath && (
            <motion.path
              d={linePath}
              fill="none"
              stroke="rgb(var(--primary))"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            />
          )}
          {pts.map((p, idx) => (
            <circle
              key={idx}
              cx={p.x}
              cy={p.y}
              r={hoveredIdx === idx || idx === pts.length - 1 ? 3 : 2}
              fill={
                hoveredIdx === idx || idx === pts.length - 1
                  ? "rgb(var(--primary))"
                  : "rgb(var(--surface))"
              }
              stroke="rgb(var(--primary))"
              strokeWidth="1.5"
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <title>{`${p.label}: ${p.value}`}</title>
            </circle>
          ))}
        </svg>
        {hoveredIdx !== null && pts[hoveredIdx] && (
          <div className="pointer-events-none absolute -top-7 right-0 whitespace-nowrap rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground shadow-sm">
            {pts[hoveredIdx].label}: {pts[hoveredIdx].value}%
          </div>
        )}
        {lastPt && hoveredIdx === null && <span className="sr-only">{lastPt.value}</span>}
      </div>
    );
  }

  if (type === "equalizer") {
    return (
      <div className="relative flex items-end gap-1 h-10 w-20 shrink-0">
        {items.map((d, i) => {
          const pct = Math.max(14, Math.round((d.value / maxVal) * 100));
          const toneClass = d.tone ? TONE_CLASSES[d.tone] : "bg-orange-500";
          return (
            <motion.span
              key={d.label + i}
              title={`${d.label}: ${d.value}`}
              initial={{ height: 4 }}
              animate={{ height: `${pct}%` }}
              transition={{ ...APPLE_SPRING, delay: 0.04 + i * 0.03 }}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={cn(
                "flex-1 rounded-full cursor-pointer transition-opacity",
                toneClass,
                hoveredIdx !== null && hoveredIdx !== i ? "opacity-45" : "opacity-90"
              )}
            />
          );
        })}
        {hoveredIdx !== null && items[hoveredIdx] && (
          <div className="pointer-events-none absolute -top-7 right-0 whitespace-nowrap rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground shadow-sm">
            {items[hoveredIdx].label}: {items[hoveredIdx].value}
          </div>
        )}
      </div>
    );
  }

  if (type === "dots") {
    return (
      <div className="relative flex items-end gap-1 h-10 w-20 shrink-0">
        {items.map((d, cIdx) => {
          const dotCount = Math.max(1, Math.min(5, Math.round((d.value / maxVal) * 5)));
          return (
            <div
              key={d.label + cIdx}
              title={`${d.label}: ${d.value}`}
              onMouseEnter={() => setHoveredIdx(cIdx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex flex-col gap-0.5 flex-1 items-center cursor-pointer"
            >
              {Array.from({ length: dotCount }).map((_, rIdx) => (
                <motion.span
                  key={rIdx}
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ ...APPLE_SPRING, delay: 0.03 + cIdx * 0.03 + rIdx * 0.02 }}
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    hoveredIdx === cIdx || cIdx === items.length - 1
                      ? "bg-primary"
                      : "bg-primary/40"
                  )}
                />
              ))}
            </div>
          );
        })}
        {hoveredIdx !== null && items[hoveredIdx] && (
          <div className="pointer-events-none absolute -top-7 right-0 whitespace-nowrap rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground shadow-sm">
            {items[hoveredIdx].label}: {items[hoveredIdx].value}
          </div>
        )}
      </div>
    );
  }

  // default: dynamic "bars"
  return (
    <div className="relative flex items-end gap-1 h-10 w-20 shrink-0">
      {items.map((d, i) => {
        const pct = Math.max(14, Math.round((d.value / maxVal) * 100));
        return (
          <motion.span
            key={d.label + i}
            title={`${d.label}: ${d.value}`}
            initial={{ height: 0 }}
            animate={{ height: `${pct}%` }}
            transition={{ ...APPLE_SPRING, delay: 0.04 + i * 0.03 }}
            onMouseEnter={() => setHoveredIdx(i)}
            onMouseLeave={() => setHoveredIdx(null)}
            className={cn(
              "flex-1 rounded-sm cursor-pointer transition-colors",
              hoveredIdx === i
                ? "bg-primary"
                : i === items.length - 1
                  ? "bg-primary/85"
                  : "bg-primary/30"
            )}
          />
        );
      })}
      {hoveredIdx !== null && items[hoveredIdx] && (
        <div className="pointer-events-none absolute -top-7 right-0 whitespace-nowrap rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground shadow-sm">
          {items[hoveredIdx].label}: {items[hoveredIdx].value}
        </div>
      )}
    </div>
  );
}

export function StatsCard({
  title,
  value,
  suffix = "",
  change,
  icon,
  viz = "bars",
  vizData,
  delay = 0,
}: StatsCardProps) {
  const TrendIcon =
    change?.direction === "up"
      ? TrendingUp
      : change?.direction === "down"
      ? TrendingDown
      : Minus;

  return (
    <SpotlightCard
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...APPLE_SPRING, delay }}
      className="group p-5 flex flex-col justify-between"
    >
      <div className="relative z-10 flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-xl bg-surface-2 border border-border/70 flex items-center justify-center shrink-0">
            {icon}
          </div>
          <p className="text-xs font-semibold text-muted truncate">{title}</p>
        </div>

        {change && (
          <span
            className={cn(
              "inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums border shrink-0",
              change.direction === "up" &&
                "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
              change.direction === "down" &&
                "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
              change.direction === "neutral" &&
                "bg-surface-2 text-muted border-border/70"
            )}
          >
            <TrendIcon className="h-3 w-3" />
            {change.value}
          </span>
        )}
      </div>

      <div className="relative z-10 flex items-end justify-between gap-3">
        <div>
          <p className="font-display text-3xl font-bold text-foreground tracking-tight tabular-nums leading-none">
            <AnimatedNumber value={value} suffix={suffix} />
          </p>
          {change && (
            <p className="text-[11px] text-muted-foreground mt-2">
              {change.label}
            </p>
          )}
        </div>

        <MiniViz type={viz} data={vizData} />
      </div>
    </SpotlightCard>
  );
}
