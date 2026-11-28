"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  FolderKanban,
  FileText,
  ShieldCheck,
  BarChart3,
  Settings,
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  Compass,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { APPLE_SPRING } from "@/components/ui/MotionPrimitives";
import { ThemeSegmentedSwitch } from "@/components/layout/ThemeToggle";

const NAV_ITEMS = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Projects", href: "/projects", icon: FolderKanban },
  { label: "Documents", href: "/documents", icon: FileText },
  { label: "Validation", href: "/validation", icon: ShieldCheck },
  { label: "Reports", href: "/reports", icon: BarChart3 },
];

const BOTTOM_NAV = [
  { label: "Settings", href: "/settings", icon: Settings },
  { label: "Help", href: "/help", icon: HelpCircle },
  { label: "Real Data Ingest", href: "/admin", icon: Zap },
];

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <motion.aside
      animate={{ width: collapsed ? 74 : 244 }}
      transition={APPLE_SPRING}
      className="relative flex flex-col h-full bg-[rgb(var(--sidebar-bg))] border-r border-[rgb(var(--sidebar-border))] shrink-0 z-30 select-none"
    >
      {/* Top — Brand Mark */}
      <div className="flex items-center px-4 h-16 border-b border-[rgb(var(--sidebar-border))] shrink-0">
        <Link href="/" className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-foreground text-background flex items-center justify-center shadow-subtle shrink-0">
            <Compass className="h-4.5 w-4.5 stroke-[2.2]" />
          </div>
          <AnimatePresence initial={false}>
            {!collapsed && (
              <motion.div
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: 0.16 }}
                className="overflow-hidden whitespace-nowrap"
              >
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display text-base font-bold tracking-tight text-foreground">
                    DPR-IQ
                  </span>
                  <span className="text-[10px] font-mono font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-surface-2 text-muted border border-border/70">
                    NHAI
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </Link>
      </div>

      {/* Navigation */}
      <div className="flex-1 py-4 px-3 overflow-y-auto space-y-6">
        <div>
          {!collapsed && (
            <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              Workspace
            </p>
          )}
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "relative group flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-colors",
                    active
                      ? "text-[rgb(var(--sidebar-active-text))] font-semibold"
                      : "text-muted hover:text-foreground hover:bg-surface-2/70"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      transition={APPLE_SPRING}
                      className="absolute inset-0 rounded-xl bg-[rgb(var(--sidebar-active))] border border-primary/15"
                    />
                  )}
                  <item.icon
                    className={cn(
                      "relative z-10 h-4 w-4 shrink-0 transition-colors",
                      active
                        ? "text-[rgb(var(--sidebar-active-text))]"
                        : "text-muted group-hover:text-foreground"
                    )}
                  />
                  <AnimatePresence initial={false}>
                    {!collapsed && (
                      <motion.span
                        initial={{ opacity: 0, width: 0 }}
                        animate={{ opacity: 1, width: "auto" }}
                        exit={{ opacity: 0, width: 0 }}
                        transition={{ duration: 0.15 }}
                        className="relative z-10 whitespace-nowrap overflow-hidden"
                      >
                        {item.label}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </Link>
              );
            })}
          </nav>
        </div>

        <div>
          {!collapsed && (
            <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              System
            </p>
          )}
          <nav className="space-y-1">
            {BOTTOM_NAV.map((item) => {
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "relative group flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-colors",
                    active
                      ? "text-[rgb(var(--sidebar-active-text))] font-semibold"
                      : "text-muted hover:text-foreground hover:bg-surface-2/70"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      transition={APPLE_SPRING}
                      className="absolute inset-0 rounded-xl bg-[rgb(var(--sidebar-active))] border border-primary/15"
                    />
                  )}
                  <item.icon className="relative z-10 h-4 w-4 shrink-0" />
                  <AnimatePresence initial={false}>
                    {!collapsed && (
                      <motion.span
                        initial={{ opacity: 0, width: 0 }}
                        animate={{ opacity: 1, width: "auto" }}
                        exit={{ opacity: 0, width: 0 }}
                        transition={{ duration: 0.15 }}
                        className="relative z-10 whitespace-nowrap overflow-hidden"
                      >
                        {item.label}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Bottom Theme Switch */}
      <div className="p-3 border-t border-[rgb(var(--sidebar-border))]">
        {!collapsed ? (
          <ThemeSegmentedSwitch />
        ) : (
          <div className="flex justify-center">
            <span className="text-[10px] font-mono text-muted">v2</span>
          </div>
        )}
      </div>

      {/* Collapse toggle */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.9 }}
        transition={APPLE_SPRING}
        onClick={() => setCollapsed(!collapsed)}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="absolute -right-3 top-[22px] h-6 w-6 rounded-full bg-surface border border-border flex items-center justify-center shadow-subtle hover:border-primary/40 text-muted hover:text-foreground transition-colors z-30 cursor-pointer"
      >
        {collapsed ? (
          <ChevronRight className="h-3.5 w-3.5" />
        ) : (
          <ChevronLeft className="h-3.5 w-3.5" />
        )}
      </motion.button>
    </motion.aside>
  );
}
