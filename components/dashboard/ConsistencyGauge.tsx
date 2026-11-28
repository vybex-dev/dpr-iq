"use client";

import { motion } from "framer-motion";
import {
  AnimatedNumber,
  APPLE_SPRING,
  SpotlightCard,
} from "@/components/ui/MotionPrimitives";

interface ConsistencyGaugeProps {
  score: number;
  label?: string;
}

const TOTAL_TICKS = 36;

export function ConsistencyGauge({
  score,
  label = "Consistency Score",
}: ConsistencyGaugeProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const activeTicks = Math.round((clamped / 100) * TOTAL_TICKS);

  const activeColor =
    clamped >= 80
      ? "#10B981"
      : clamped >= 55
      ? "#F59E0B"
      : "#EF4444";

  const statusText =
    clamped >= 80
      ? "High Compliance"
      : clamped >= 55
      ? "Moderate Issues"
      : "Needs Revision";

  const statusPill =
    clamped >= 80
      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
      : clamped >= 55
      ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
      : "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20";

  return (
    <SpotlightCard className="p-5 flex items-center gap-5">
      {/* Segmented Precision Tick Ring */}
      <div className="relative h-32 w-32 shrink-0 flex items-center justify-center">
        <svg className="h-32 w-32 -rotate-90" viewBox="0 0 128 128">
          {Array.from({ length: TOTAL_TICKS }).map((_, i) => {
            const angle = (i / TOTAL_TICKS) * 360;
            const isActive = i < activeTicks;
            return (
              <motion.line
                key={i}
                x1="64"
                y1="10"
                x2="64"
                y2="20"
                stroke={isActive ? activeColor : "currentColor"}
                strokeWidth="3"
                strokeLinecap="round"
                transform={`rotate(${angle} 64 64)`}
                className={isActive ? "" : "text-border"}
                initial={{ opacity: 0.25 }}
                animate={{ opacity: isActive ? 1 : 0.45 }}
                transition={{ ...APPLE_SPRING, delay: i * 0.012 }}
              />
            );
          })}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-bold text-foreground tabular-nums">
            <AnimatedNumber value={clamped} suffix="%" />
          </span>
          <span className="text-[10px] font-mono uppercase tracking-wider text-muted">
            INDEX
          </span>
        </div>
      </div>

      <div className="min-w-0 space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
          {label}
        </p>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusPill}`}
          >
            {statusText}
          </span>
        </div>
        <p className="text-xs text-muted leading-relaxed pt-0.5">
          Weighted across IRC geometric checks, schedule cross-validation, and
          package completeness.
        </p>
      </div>
    </SpotlightCard>
  );
}
