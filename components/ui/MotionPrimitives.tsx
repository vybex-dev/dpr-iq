"use client";

import {
  motion,
  useSpring,
  useMotionTemplate,
  useMotionValue,
  type HTMLMotionProps,
} from "framer-motion";
import { useEffect, useState, type ReactNode, type MouseEvent } from "react";
import { cn } from "@/lib/utils";

/* ─── Apple Fluid Design Springs (Emil Kowalski / WWDC Fluid Interfaces) ───── */
export const APPLE_SPRING = {
  type: "spring" as const,
  stiffness: 420,
  damping: 34,
  mass: 0.8,
};

export const APPLE_SHEET_SPRING = {
  type: "spring" as const,
  stiffness: 340,
  damping: 32,
  mass: 0.9,
};

export const APPLE_GENTLE_SPRING = {
  type: "spring" as const,
  stiffness: 260,
  damping: 28,
};

/* ─── Animate UI: Spring-interpolated numeric counter ────────────────────────── */
export function AnimatedNumber({
  value,
  suffix = "",
  className,
}: {
  value: number | string;
  suffix?: string;
  className?: string;
}) {
  const numeric = typeof value === "number" ? value : Number.NaN;
  const isNum = !Number.isNaN(numeric);
  const spring = useSpring(isNum ? numeric : 0, {
    stiffness: 180,
    damping: 26,
    mass: 0.8,
  });
  const [display, setDisplay] = useState(isNum ? Math.round(numeric) : 0);

  useEffect(() => {
    if (!isNum) return;
    spring.set(numeric);
  }, [isNum, numeric, spring]);

  useEffect(() => {
    const unsub = spring.on("change", (v) => setDisplay(Math.round(v)));
    return () => unsub();
  }, [spring]);

  if (!isNum) {
    return <span className={cn("tabular-nums", className)}>{value}</span>;
  }

  return (
    <span className={cn("tabular-nums", className)}>
      {display.toLocaleString("en-IN")}
      {suffix}
    </span>
  );
}

/* ─── Vengeance UI / ForgeGUI: Precision Spotlight Surface Card ─────────────── */
interface SpotlightCardProps extends HTMLMotionProps<"div"> {
  children: ReactNode;
  className?: string;
  spotlight?: boolean;
}

export function SpotlightCard({
  children,
  className,
  spotlight = true,
  ...props
}: SpotlightCardProps) {
  const mouseX = useMotionValue(-999);
  const mouseY = useMotionValue(-999);

  function handleMouseMove(e: MouseEvent<HTMLDivElement>) {
    if (!spotlight) return;
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set(e.clientX - rect.left);
    mouseY.set(e.clientY - rect.top);
  }

  function handleMouseLeave() {
    mouseX.set(-999);
    mouseY.set(-999);
  }

  const spotlightBg = useMotionTemplate`radial-gradient(320px circle at ${mouseX}px ${mouseY}px, rgba(59, 130, 246, 0.065), transparent 75%)`;

  return (
    <motion.div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={cn(
        "surface-card relative rounded-2xl overflow-hidden",
        className
      )}
      {...props}
    >
      {spotlight && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: spotlightBg }}
        />
      )}
      {children}
    </motion.div>
  );
}

/* ─── HeroUI / Apple Segmented Control (shared layoutId spring pill) ─────────── */
export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  className,
}: {
  options: Array<SegmentOption<T>>;
  value: T;
  onChange: (val: T) => void;
  layoutId: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn(
        "inline-flex items-center p-1 rounded-xl bg-surface-2 border border-border/80",
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap select-none",
              active
                ? "text-foreground"
                : "text-muted hover:text-foreground"
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={APPLE_SPRING}
                className="absolute inset-0 rounded-lg bg-surface border border-border/70 shadow-subtle"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {opt.label}
              {opt.count !== undefined && (
                <span
                  className={cn(
                    "tabular-nums text-[10px] px-1.5 py-0.2 rounded-full",
                    active
                      ? "bg-primary/10 text-primary font-semibold"
                      : "bg-border/60 text-muted"
                  )}
                >
                  {opt.count}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ─── Uiverse / UIlora / Apple Tactile Button ───────────────────────────────── */
interface TactileButtonProps extends HTMLMotionProps<"button"> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  children: ReactNode;
}

export function TactileButton({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: TactileButtonProps) {
  const variants = {
    primary:
      "bg-primary text-primary-foreground border border-primary-hover/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_1px_2px_rgba(15,23,42,0.12)] hover:bg-primary-hover",
    secondary:
      "bg-surface text-foreground border border-border shadow-subtle hover:bg-surface-2/80 hover:border-border",
    ghost:
      "bg-transparent text-muted hover:text-foreground hover:bg-surface-2/70 border border-transparent",
    danger:
      "bg-red-600/10 text-red-600 dark:text-red-400 border border-red-500/25 hover:bg-red-600/15",
  };

  const sizes = {
    sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
    md: "h-9 px-4 text-xs font-semibold rounded-xl gap-2",
    lg: "h-11 px-5 text-sm font-semibold rounded-xl gap-2",
  };

  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      transition={APPLE_SPRING}
      className={cn(
        "inline-flex items-center justify-center font-medium transition-colors disabled:opacity-55 disabled:pointer-events-none select-none cursor-pointer",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </motion.button>
  );
}
