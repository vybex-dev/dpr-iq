"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import {
  AlertTriangle,
  FileText,
  FolderKanban,
  Keyboard,
  Search,
  Sparkles,
  BarChart3,
  CheckCircle2,
  Sun,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useAuthContext } from "@/components/providers/AuthProvider";
import {
  getUserDocuments,
  getUserObservations,
  getUserProjects,
} from "@/lib/firebase/firestore";
import type { Observation, Project, ProjectDocument } from "@/lib/types";

export function CommandPalette() {
  const { user } = useAuthContext();
  const router = useRouter();
  const { theme, setTheme } = useTheme();

  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [observations, setObservations] = useState<Observation[]>([]);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener("dpr-iq:open-command", onOpen);

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("dpr-iq:open-command", onOpen);
    };
  }, []);

  useEffect(() => {
    if (!user || !open) return;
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
  }, [user, open]);

  if (!open) return null;

  const navigate = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-sm pt-[14vh] p-4 no-print"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
      >
        <Command className="flex flex-col" label="DPR-IQ Command Palette">
          <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
            <Search className="h-4 w-4 text-muted shrink-0" />
            <Command.Input
              autoFocus
              placeholder="Search projects, observations, documents, or actions…"
              className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            <kbd className="rounded-md border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-muted">
              ESC
            </kbd>
          </div>

          <Command.List className="max-h-[360px] overflow-y-auto p-2 space-y-2">
            <Command.Empty className="py-10 text-center text-xs text-muted">
              No matching projects, observations, or documents.
            </Command.Empty>

            <Command.Group
              heading="Quick Actions"
              className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2 py-1"
            >
              <Command.Item
                value="Ask DPR-IQ AI Assistant Chat"
                onSelect={() => {
                  setOpen(false);
                  window.dispatchEvent(new CustomEvent("dpr-iq:open-ai-chat"));
                }}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-foreground aria-selected:bg-primary/10 aria-selected:text-primary cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Ask DPR-IQ AI Assistant
                </span>
                <kbd className="font-mono text-[10px] text-muted">⌘J</kbd>
              </Command.Item>

              <Command.Item
                value="Run AI Validation"
                onSelect={() => navigate("/validation")}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-foreground aria-selected:bg-primary/10 aria-selected:text-primary cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                  Go to AI Validation
                </span>
                <kbd className="font-mono text-[10px] text-muted">R</kbd>
              </Command.Item>

              <Command.Item
                value="Export Reports PDF Excel JSON"
                onSelect={() => navigate("/reports")}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-foreground aria-selected:bg-primary/10 aria-selected:text-primary cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <BarChart3 className="h-3.5 w-3.5 text-indigo-400" />
                  Open Reports &amp; Exports
                </span>
                <kbd className="font-mono text-[10px] text-muted">E</kbd>
              </Command.Item>

              <Command.Item
                value="Keyboard Shortcuts Help"
                onSelect={() => {
                  setOpen(false);
                  window.dispatchEvent(new CustomEvent("dpr-iq:open-shortcuts"));
                }}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-foreground aria-selected:bg-primary/10 aria-selected:text-primary cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Keyboard className="h-3.5 w-3.5 text-muted" />
                  Keyboard Shortcuts
                </span>
                <kbd className="font-mono text-[10px] text-muted">?</kbd>
              </Command.Item>

              <Command.Item
                value="Toggle Light Dark Theme"
                onSelect={() => {
                  setTheme(theme === "dark" ? "light" : "dark");
                  setOpen(false);
                }}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-foreground aria-selected:bg-primary/10 aria-selected:text-primary cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  Toggle {theme === "dark" ? "Light" : "Dark"} Theme
                </span>
              </Command.Item>
            </Command.Group>

            {projects.length > 0 && (
              <Command.Group
                heading="Projects"
                className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2 py-1"
              >
                {projects.slice(0, 6).map((p) => (
                  <Command.Item
                    key={p.id}
                    value={`${p.highwayCode} ${p.name}`}
                    onSelect={() => navigate(`/projects/${p.id}`)}
                    className="flex items-center justify-between rounded-xl px-3 py-2 text-xs text-foreground aria-selected:bg-surface-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <FolderKanban className="h-3.5 w-3.5 text-primary shrink-0" />
                      <span className="font-mono font-semibold text-primary">
                        {p.highwayCode}
                      </span>
                      <span className="truncate">{p.name}</span>
                    </span>
                    <span className="font-mono text-[10px] text-muted shrink-0">
                      {p.consistencyScore}%
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {observations.length > 0 && (
              <Command.Group
                heading="Observations"
                className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2 py-1"
              >
                {observations.slice(0, 8).map((obs) => (
                  <Command.Item
                    key={obs.id}
                    value={`${obs.severity} ${obs.title} ${obs.sourceDoc} ${obs.codeReference ?? ""}`}
                    onSelect={() =>
                      navigate(`/projects/${obs.projectId}/validation`)
                    }
                    className="flex items-center justify-between rounded-xl px-3 py-2 text-xs text-foreground aria-selected:bg-surface-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <AlertTriangle
                        className={`h-3.5 w-3.5 shrink-0 ${
                          obs.severity === "critical"
                            ? "text-red-400"
                            : obs.severity === "major"
                              ? "text-orange-400"
                              : "text-yellow-400"
                        }`}
                      />
                      <span className="truncate">{obs.title}</span>
                    </span>
                    <span className="font-mono text-[10px] uppercase text-muted shrink-0">
                      {obs.severity}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {documents.length > 0 && (
              <Command.Group
                heading="Documents"
                className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2 py-1"
              >
                {documents.slice(0, 6).map((d) => (
                  <Command.Item
                    key={d.id}
                    value={`${d.fileName} ${d.category}`}
                    onSelect={() =>
                      navigate(`/projects/${d.projectId}/documents`)
                    }
                    className="flex items-center justify-between rounded-xl px-3 py-2 text-xs text-foreground aria-selected:bg-surface-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <FileText className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                      <span className="truncate">{d.fileName}</span>
                    </span>
                    <span className="font-mono text-[10px] text-muted shrink-0">
                      {d.pageCount ?? 0}p
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
