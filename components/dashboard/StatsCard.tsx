"use client";

import { ReactNode } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import {
  AnimatedNumber,
  APPLE_SPRING,
  SpotlightCard,
} from "@/components/ui/MotionPrimitives";

export type MiniVizType = "bars" | "sparkline" | "equalizer" | "dots";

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
  delay?: number;
}

function MiniViz({ type }: { type: MiniVizType }) {
  if (type === "bars") {
    const heights = [38, 62, 48, 82, 68, 95];
    return (
      <div className="flex items-end gap-1 h-10 w-16 shrink-0" aria-hidden>
        {heights.map((h, i) => (
          <motion.span
            key={i}
            initial={{ height: 0 }}
            animate={{ height: `${h}%` }}
            transition={{ ...APPLE_SPRING, delay: 0.05 + i * 0.03 }}
            className={cn(
              "flex-1 rounded-sm",
              i === heights.length - 1
                ? "bg-primary"
                : i >= heights.length - 2
                ? "bg-primary/60"
                : "bg-primary/20"
            )}
          />
        ))}
      </div>
    );
  }

  if (type === "sparkline") {
    return (
      <svg
        viewBox="0 0 80 36"
        className="h-10 w-20 shrink-0 overflow-visible"
        aria-hidden
      >
        <defs>
          <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity="0.28" />
            <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M2,28 C12,26 16,14 26,18 C36,22 42,8 54,12 C64,15 70,4 78,6 L78,35 L2,35 Z"
          fill="url(#sparkFill)"
        />
        <motion.path
          d="M2,28 C12,26 16,14 26,18 C36,22 42,8 54,12 C64,15 70,4 78,6"
          fill="none"
          stroke="rgb(var(--primary))"
          strokeWidth="2"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        />
        <circle cx="78" cy="6" r="2.5" fill="rgb(var(--primary))" />
      </svg>
    );
  }

  if (type === "equalizer") {
    const bars = [45, 85, 60, 95, 50, 72, 40];
    return (
      <div className="flex items-center gap-1 h-10 w-16 shrink-0" aria-hidden>
        {bars.map((h, i) => (
          <motion.span
            key={i}
            initial={{ height: 4 }}
            animate={{ height: `${h}%` }}
            transition={{ ...APPLE_SPRING, delay: 0.04 + i * 0.025 }}
            className={cn(
              "flex-1 rounded-full",
              i === 3 ? "bg-orange-500" : "bg-orange-500/30"
            )}
          />
        ))}
      </div>
    );
  }

  // dots
  const cols = [2, 3, 2, 4, 3, 5];
  return (
    <div className="flex items-end gap-1 h-10 w-16 shrink-0" aria-hidden>
      {cols.map((count, cIdx) => (
        <div key={cIdx} className="flex flex-col gap-1 flex-1 items-center">
          {Array.from({ length: count }).map((_, rIdx) => (
            <span
              key={rIdx}
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                cIdx === cols.length - 1
                  ? "bg-emerald-500"
                  : "bg-emerald-500/35"
              )}
            />
          ))}
        </div>
      ))}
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

        <MiniViz type={viz} />
      </div>
    </SpotlightCard>
  );
}
