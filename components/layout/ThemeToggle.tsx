"use client";

import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useSyncExternalStore } from "react";
import { APPLE_SPRING } from "@/components/ui/MotionPrimitives";
import { cn } from "@/lib/utils";

const emptySubscribe = () => () => {};

function useHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const mounted = useHydrated();

  if (!mounted) return <div className="h-9 w-9" />;

  const isDark = theme === "dark";

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.94 }}
      transition={APPLE_SPRING}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className="relative h-9 w-9 rounded-xl border border-border bg-surface hover:bg-surface-2 flex items-center justify-center transition-colors shadow-subtle cursor-pointer"
      aria-label="Toggle theme"
    >
      <AnimatePresence mode="wait" initial={false}>
        {isDark ? (
          <motion.div
            key="moon"
            initial={{ rotate: -60, opacity: 0, scale: 0.7 }}
            animate={{ rotate: 0, opacity: 1, scale: 1 }}
            exit={{ rotate: 60, opacity: 0, scale: 0.7 }}
            transition={APPLE_SPRING}
          >
            <Moon className="h-4 w-4 text-primary" />
          </motion.div>
        ) : (
          <motion.div
            key="sun"
            initial={{ rotate: 60, opacity: 0, scale: 0.7 }}
            animate={{ rotate: 0, opacity: 1, scale: 1 }}
            exit={{ rotate: -60, opacity: 0, scale: 0.7 }}
            transition={APPLE_SPRING}
          >
            <Sun className="h-4 w-4 text-amber-500" />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

export function ThemeSegmentedSwitch() {
  const { theme, setTheme } = useTheme();
  const mounted = useHydrated();

  if (!mounted) {
    return <div className="h-9 w-full rounded-xl bg-surface-2" />;
  }

  const isDark = theme === "dark";

  return (
    <div
      role="group"
      aria-label="Color theme"
      className="grid grid-cols-2 p-1 rounded-xl bg-surface-2 border border-border/80"
    >
      <button
        type="button"
        onClick={() => setTheme("light")}
        className={cn(
          "relative flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer",
          !isDark ? "text-foreground" : "text-muted hover:text-foreground"
        )}
      >
        {!isDark && (
          <motion.span
            layoutId="sidebar-theme-pill"
            transition={APPLE_SPRING}
            className="absolute inset-0 rounded-lg bg-surface border border-border/70 shadow-subtle"
          />
        )}
        <Sun className="relative z-10 h-3.5 w-3.5" />
        <span className="relative z-10">Light</span>
      </button>

      <button
        type="button"
        onClick={() => setTheme("dark")}
        className={cn(
          "relative flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer",
          isDark ? "text-foreground" : "text-muted hover:text-foreground"
        )}
      >
        {isDark && (
          <motion.span
            layoutId="sidebar-theme-pill"
            transition={APPLE_SPRING}
            className="absolute inset-0 rounded-lg bg-surface border border-border/70 shadow-subtle"
          />
        )}
        <Moon className="relative z-10 h-3.5 w-3.5" />
        <span className="relative z-10">Dark</span>
      </button>
    </div>
  );
}
