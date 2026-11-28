"use client";

import { useAuthContext } from "@/components/providers/AuthProvider";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { signOut } from "@/lib/firebase/auth";
import {
  getUserProjects,
  getUserDocuments,
  getUserObservations,
} from "@/lib/firebase/firestore";
import { useRouter, usePathname } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  Bell,
  Search,
  LogOut,
  User,
  ChevronDown,
  Settings,
  FolderKanban,
  FileText,
  AlertTriangle,
  CheckCircle2,
  X,
  ArrowRight,
} from "lucide-react";
import { useState, useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { APPLE_SPRING, APPLE_SHEET_SPRING } from "@/components/ui/MotionPrimitives";
import type { Observation, Project, ProjectDocument } from "@/lib/types";

const BREADCRUMB_MAP: Record<string, string> = {
  "": "Overview",
  projects: "Projects",
  documents: "Documents",
  validation: "Validation",
  reports: "Reports",
  settings: "Settings",
  help: "Help & Reference",
};

const QUICK_ROUTES = [
  { label: "Dashboard", href: "/", desc: "Analytics & overview" },
  { label: "Projects", href: "/projects", desc: "Manage DPR projects" },
  { label: "Documents", href: "/documents", desc: "Upload & parse PDFs" },
  { label: "Validation", href: "/validation", desc: "Run live AI checks" },
  { label: "Reports", href: "/reports", desc: "Export NHAI audit PDFs" },
  { label: "Settings", href: "/settings", desc: "Workspace & AI config" },
];

export function Header() {
  const { user } = useAuthContext();
  const router = useRouter();
  const pathname = usePathname();

  const [dropOpen, setDropOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [unread, setUnread] = useState(true);

  const [projects, setProjects] = useState<Project[]>([]);
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [observations, setObservations] = useState<Observation[]>([]);

  const headerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const segments = pathname.split("/").filter(Boolean);
  const crumb = segments[0]
    ? BREADCRUMB_MAP[segments[0]] ?? segments[0]
    : "Overview";

  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.all([
      getUserProjects(user.uid),
      getUserDocuments(user.uid),
      getUserObservations(user.uid),
    ])
      .then(([p, d, o]) => {
        if (!active) return;
        setProjects(p);
        setDocuments(d);
        setObservations(o);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setNotifOpen(false);
        setDropOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 40);
    } else {
      setSearchQuery("");
    }
  }, [searchOpen]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setDropOpen(false);
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  async function handleSignOut() {
    await signOut();
    router.replace("/login");
  }

  const notifications = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      desc: string;
      href: string;
      type: "critical" | "doc" | "done";
    }> = [];

    const critCount = observations.filter(
      (o) => o.severity === "critical"
    ).length;
    if (critCount > 0) {
      items.push({
        id: "crit",
        title: `${critCount} Critical IRC / DPR issue${critCount > 1 ? "s" : ""}`,
        desc: "Review evidence-linked findings in Validation",
        href: "/validation",
        type: "critical",
      });
    }

    for (const d of documents.slice(0, 3)) {
      items.push({
        id: `d_${d.id}`,
        title:
          d.status === "extracted" ? "AI Extraction Complete" : "Document Ready",
        desc: d.fileName,
        href: `/projects/${d.projectId}/documents`,
        type: d.status === "extracted" ? "done" : "doc",
      });
    }

    return items;
  }, [observations, documents]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchedRoutes = QUICK_ROUTES.filter(
      (r) =>
        !q ||
        r.label.toLowerCase().includes(q) ||
        r.desc.toLowerCase().includes(q)
    );
    const matchedProjects = projects
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.highwayCode.toLowerCase().includes(q)
      )
      .slice(0, 4);
    const matchedDocs = documents
      .filter((d) => !q || d.fileName.toLowerCase().includes(q))
      .slice(0, 4);

    return { matchedRoutes, matchedProjects, matchedDocs };
  }, [searchQuery, projects, documents]);

  return (
    <>
      <header
        ref={headerRef}
        className="relative z-40 h-16 flex items-center justify-between px-6 border-b border-border surface-glass shrink-0"
      >
        {/* Left — Breadcrumb */}
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted font-medium">DPR-IQ</span>
          <span className="text-muted-foreground/60">/</span>
          <span className="font-display font-semibold text-foreground">
            {crumb}
          </span>
        </div>

        {/* Right — Actions */}
        <div className="flex items-center gap-2.5">
          {/* Search / Command Palette Trigger */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={APPLE_SPRING}
            onClick={() => {
              window.dispatchEvent(new CustomEvent("dpr-iq:open-command"));
              setNotifOpen(false);
              setDropOpen(false);
            }}
            className="flex items-center gap-2.5 h-9 px-3.5 rounded-xl border border-border bg-surface-2/70 hover:bg-surface-2 text-xs text-muted hover:text-foreground transition-colors cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Command Palette…</span>
            <kbd className="hidden md:inline-flex items-center ml-2 text-[10px] bg-surface border border-border px-1.5 py-0.5 rounded-md font-mono text-muted">
              ⌘K
            </kbd>
          </motion.button>

          {/* Keyboard Shortcuts */}
          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("dpr-iq:open-shortcuts"))
            }
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
            className="hidden sm:flex h-9 w-9 rounded-xl border border-border bg-surface hover:bg-surface-2 items-center justify-center text-xs font-mono font-bold text-muted hover:text-foreground transition-colors shadow-subtle cursor-pointer"
          >
            ?
          </button>

          {/* Notifications */}
          <div className="relative">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={APPLE_SPRING}
              onClick={() => {
                setNotifOpen((v) => !v);
                setDropOpen(false);
                setUnread(false);
              }}
              aria-label="Notifications"
              className="relative h-9 w-9 rounded-xl border border-border bg-surface hover:bg-surface-2 flex items-center justify-center transition-colors shadow-subtle cursor-pointer"
            >
              <Bell className="h-4 w-4 text-muted" />
              {unread && notifications.length > 0 && (
                <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-primary ring-2 ring-surface" />
              )}
            </motion.button>

            <AnimatePresence>
              {notifOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.96 }}
                  transition={APPLE_SPRING}
                  className="absolute right-0 top-11 w-80 rounded-2xl border border-border bg-surface shadow-card-hover z-50 overflow-hidden"
                >
                  <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      Notifications
                    </span>
                    <span className="text-[11px] tabular-nums text-muted">
                      {notifications.length} updates
                    </span>
                  </div>

                  {notifications.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-muted">
                      All caught up. No new notifications.
                    </div>
                  ) : (
                    <div className="divide-y divide-border/70 max-h-72 overflow-y-auto">
                      {notifications.map((n) => (
                        <Link
                          key={n.id}
                          href={n.href}
                          onClick={() => setNotifOpen(false)}
                          className="flex items-start gap-3 px-4 py-3 hover:bg-surface-2/70 transition-colors"
                        >
                          {n.type === "critical" ? (
                            <AlertTriangle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                          ) : n.type === "done" ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                          ) : (
                            <FileText className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground">
                              {n.title}
                            </p>
                            <p className="text-[11px] text-muted truncate mt-0.5">
                              {n.desc}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <ThemeToggle />

          {/* User menu */}
          <div className="relative">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              transition={APPLE_SPRING}
              onClick={() => {
                setDropOpen((v) => !v);
                setNotifOpen(false);
              }}
              className="flex items-center gap-2 h-9 pl-1.5 pr-2.5 rounded-xl border border-border bg-surface hover:bg-surface-2 transition-colors shadow-subtle cursor-pointer"
            >
              {user?.photoURL ? (
                <Image
                  src={user.photoURL}
                  alt={user.displayName ?? "User"}
                  width={26}
                  height={26}
                  className="rounded-lg object-cover"
                />
              ) : (
                <div className="h-6.5 w-6.5 rounded-lg bg-foreground text-background flex items-center justify-center">
                  <User className="h-3.5 w-3.5" />
                </div>
              )}
              <span className="hidden sm:block text-xs font-semibold text-foreground max-w-[110px] truncate">
                {user?.displayName?.split(" ")[0] ?? "User"}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-muted transition-transform duration-200 ${
                  dropOpen ? "rotate-180" : ""
                }`}
              />
            </motion.button>

            <AnimatePresence>
              {dropOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.96 }}
                  transition={APPLE_SPRING}
                  className="absolute right-0 top-11 w-60 rounded-2xl border border-border bg-surface shadow-card-hover z-50 overflow-hidden"
                >
                  <div className="px-4 py-3 border-b border-border">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {user?.displayName || "User"}
                    </p>
                    <p className="text-[11px] text-muted truncate mt-0.5">
                      {user?.email}
                    </p>
                  </div>

                  <div className="p-1.5 space-y-0.5">
                    <Link
                      href="/settings"
                      onClick={() => setDropOpen(false)}
                      className="flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-xs font-medium text-muted hover:text-foreground hover:bg-surface-2 transition-colors"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      Settings
                    </Link>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-xs font-medium text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Command Search Palette (⌘K) */}
      <AnimatePresence>
        {searchOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Command search"
            className="fixed inset-0 z-50 flex items-start justify-center pt-20 p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setSearchOpen(false)}
              className="absolute inset-0 bg-black/45 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -10 }}
              transition={APPLE_SHEET_SPRING}
              className="relative w-full max-w-lg rounded-2xl border border-border bg-surface shadow-card-hover overflow-hidden"
            >
              <div className="flex items-center gap-3 px-4 py-3.5 border-b border-border">
                <Search className="h-4 w-4 text-muted shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search projects, documents, or pages…"
                  className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  aria-label="Close search"
                  className="p-1 rounded-lg text-muted hover:text-foreground hover:bg-surface-2 transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="max-h-80 overflow-y-auto p-2 space-y-3">
                {searchResults.matchedProjects.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      Projects
                    </p>
                    {searchResults.matchedProjects.map((p) => (
                      <Link
                        key={p.id}
                        href={`/projects/${p.id}`}
                        onClick={() => setSearchOpen(false)}
                        className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-surface-2 text-xs transition-colors"
                      >
                        <span className="flex items-center gap-2 font-medium text-foreground">
                          <FolderKanban className="h-3.5 w-3.5 text-primary" />
                          <span className="font-mono text-primary font-semibold">
                            {p.highwayCode}
                          </span>
                          <span className="truncate max-w-[240px]">
                            {p.name}
                          </span>
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-muted" />
                      </Link>
                    ))}
                  </div>
                )}

                {searchResults.matchedDocs.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      Documents
                    </p>
                    {searchResults.matchedDocs.map((d) => (
                      <Link
                        key={d.id}
                        href={`/projects/${d.projectId}/documents`}
                        onClick={() => setSearchOpen(false)}
                        className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-surface-2 text-xs transition-colors"
                      >
                        <span className="flex items-center gap-2 font-medium text-foreground truncate">
                          <FileText className="h-3.5 w-3.5 text-primary shrink-0" />
                          <span className="truncate">{d.fileName}</span>
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-muted shrink-0" />
                      </Link>
                    ))}
                  </div>
                )}

                {searchResults.matchedRoutes.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      Navigation
                    </p>
                    {searchResults.matchedRoutes.map((r) => (
                      <Link
                        key={r.href}
                        href={r.href}
                        onClick={() => setSearchOpen(false)}
                        className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-surface-2 text-xs transition-colors"
                      >
                        <span className="font-medium text-foreground">
                          {r.label}
                          <span className="text-muted font-normal ml-2">
                            {r.desc}
                          </span>
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-muted" />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
