"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Bot,
  ChevronDown,
  FileText,
  Loader2,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useAuthContext } from "@/components/providers/AuthProvider";
import { useAppStore } from "@/store";
import {
  getExtractedDataByProject,
  getProjectDocuments,
  getProjectObservations,
  getUserProjects,
} from "@/lib/firebase/firestore";
import {
  buildProjectRAGContext,
  extractCitations,
  type ProjectRAGPayload,
} from "@/lib/ai/chatContext";
import type {
  ExtractedDocumentData,
  Observation,
  Project,
  ProjectDocument,
} from "@/lib/types";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider?: "gemini" | "groq" | "local";
}

const DEMO_PROMPTS = [
  "What chainages have discrepancies?",
  "Show me all critical IRC violations",
  "Explain observation #3",
];

let cachedDisplayTransition: boolean | undefined;
function canTransitionDisplay(): boolean {
  if (cachedDisplayTransition !== undefined) return cachedDisplayTransition;
  if (
    typeof window === "undefined" ||
    !window.CSS?.supports?.("transition-behavior", "allow-discrete") ||
    !document.body
  ) {
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText =
    "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  cachedDisplayTransition = getComputedStyle(probe).display === "block";
  probe.remove();
  return cachedDisplayTransition;
}

function supportsTopLayerExit(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.CSS?.supports?.("overlay", "auto")) &&
    canTransitionDisplay()
  );
}

/**
 * Lightweight markdown formatter for bold, inline code, and bullet lists.
 */
function renderFormattedText(text: string) {
  const lines = text.split("\n");
  return lines.map((line, lineIdx) => {
    const trimmed = line.trim();
    const isBullet = trimmed.startsWith("- ") || trimmed.startsWith("* ");
    const content = isBullet ? trimmed.slice(2) : line;

    const parts = content.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={i} className="font-semibold text-foreground">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code
            key={i}
            className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-primary"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return part;
    });

    if (isBullet) {
      return (
        <div key={lineIdx} className="flex gap-2 pl-1">
          <span className="text-primary select-none">•</span>
          <span className="flex-1">{parts}</span>
        </div>
      );
    }

    if (!trimmed) {
      return <div key={lineIdx} className="h-2" />;
    }

    return <p key={lineIdx}>{parts}</p>;
  });
}

export function AIAssistantDrawer() {
  const { user } = useAuthContext();
  const pathname = usePathname();
  const activeProjectId = useAppStore((s) => s.activeProjectId);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [contextLoading, setContextLoading] = useState(false);

  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [extractedData, setExtractedData] = useState<ExtractedDocumentData[]>([]);
  const [observations, setObservations] = useState<Observation[]>([]);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeProvider, setActiveProvider] = useState<
    "gemini" | "groq" | "local" | null
  >(null);

  // Detect project ID from URL `/projects/[id]...`
  const routeProjectId = useMemo(() => {
    const match = pathname.match(/^\/projects\/([^/]+)/);
    return match?.[1] ?? null;
  }, [pathname]);

  const openDrawer = useCallback(() => {
    const el = dialogRef.current;
    if (!el) return;
    el.removeAttribute("data-closing");
    if (typeof el.showPopover === "function") {
      try {
        if (!el.matches(":popover-open")) {
          el.showPopover();
        }
      } catch {
        el.setAttribute("open", "");
      }
    } else {
      el.setAttribute("open", "");
    }
    setIsOpen(true);
    setTimeout(() => inputRef.current?.focus(), 60);
  }, []);

  const closeDrawer = useCallback(async () => {
    const el = dialogRef.current;
    if (!el) return;

    if (!supportsTopLayerExit()) {
      el.setAttribute("data-closing", "");
      const animations = el.getAnimations({ subtree: true });
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 400)),
        ]);
      }
      if (!el.hasAttribute("data-closing")) return;
      el.removeAttribute("data-closing");
    }

    if (typeof el.hidePopover === "function") {
      try {
        if (el.matches(":popover-open")) {
          el.hidePopover();
        }
      } catch {
        el.removeAttribute("open");
      }
    } else {
      el.removeAttribute("open");
    }
    setIsOpen(false);
  }, []);

  const toggleDrawer = useCallback(() => {
    if (isOpen) {
      void closeDrawer();
    } else {
      openDrawer();
    }
  }, [isOpen, closeDrawer, openDrawer]);

  // Global Cmd+J / Ctrl+J shortcut, Command Palette trigger & Esc to close
  useEffect(() => {
    const onOpenChat = () => openDrawer();
    window.addEventListener("dpr-iq:open-ai-chat", onOpenChat);

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        toggleDrawer();
      } else if (e.key === "Escape" && isOpen) {
        e.preventDefault();
        void closeDrawer();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("dpr-iq:open-ai-chat", onOpenChat);
    };
  }, [isOpen, toggleDrawer, closeDrawer, openDrawer]);

  // Load user's projects
  useEffect(() => {
    if (!user) return;
    let active = true;
    getUserProjects(user.uid)
      .then((list) => {
        if (!active) return;
        setProjects(list);
        if (!selectedProjectId && list.length > 0) {
          setSelectedProjectId(
            routeProjectId ?? activeProjectId ?? list[0].id
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, routeProjectId, activeProjectId, selectedProjectId]);

  // Keep selected project synced with route if user navigates into a project
  useEffect(() => {
    if (routeProjectId && projects.some((p) => p.id === routeProjectId)) {
      setSelectedProjectId(routeProjectId);
    }
  }, [routeProjectId, projects]);

  // Load selected project's RAG context (documents, extractedData, observations)
  useEffect(() => {
    if (!user || !selectedProjectId) return;
    let active = true;
    setContextLoading(true);

    Promise.all([
      getProjectDocuments(selectedProjectId, user.uid),
      getExtractedDataByProject(selectedProjectId, user.uid),
      getProjectObservations(selectedProjectId, user.uid),
    ])
      .then(([docs, ext, obs]) => {
        if (!active) return;
        setDocuments(docs);
        setExtractedData(ext);
        setObservations(obs);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setContextLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, selectedProjectId, isOpen]);

  // Scroll to bottom when messages stream
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  const ragPayload: ProjectRAGPayload = useMemo(
    () => ({
      project: selectedProject,
      documents,
      extractedData,
      observations,
    }),
    [selectedProject, documents, extractedData, observations]
  );

  const projectContext = useMemo(
    () => buildProjectRAGContext(ragPayload),
    [ragPayload]
  );

  const sendMessage = useCallback(
    async (textOverride?: string) => {
      const prompt = (textOverride ?? input).trim();
      if (!prompt || isStreaming) return;

      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: "user",
        content: prompt,
      };
      const assistantId = `a_${Date.now()}`;
      const assistantPlaceholder: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
      };

      const history = [...messages, userMsg];
      setMessages([...history, assistantPlaceholder]);
      if (!textOverride) setInput("");
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            messages: history.map((m) => ({
              role: m.role,
              content: m.content,
            })),
            projectContext,
            fallbackPayload: ragPayload,
          }),
        });

        if (!res.ok || !res.body) {
          throw new Error(`Chat request failed (${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let currentEvent = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            if (line.startsWith("event:")) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith("data:")) {
              const jsonStr = line.slice(5).trim();
              if (!jsonStr) continue;
              try {
                const data = JSON.parse(jsonStr) as {
                  text?: string;
                  provider?: "gemini" | "groq" | "local";
                  error?: string;
                };
                if (currentEvent === "meta" && data.provider) {
                  setActiveProvider(data.provider);
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantId
                        ? { ...m, provider: data.provider }
                        : m
                    )
                  );
                } else if (currentEvent === "token" && data.text) {
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantId
                        ? { ...m, content: m.content + data.text }
                        : m
                    )
                  );
                } else if (currentEvent === "error" && data.error) {
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantId
                        ? {
                            ...m,
                            content:
                              m.content ||
                              `Unable to complete response: ${data.error}`,
                          }
                        : m
                    )
                  );
                }
              } catch {
                // ignore malformed chunk
              }
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content:
                      m.content ||
                      "Connection interrupted while streaming response. Please try again.",
                  }
                : m
            )
          );
        }
      } finally {
        abortRef.current = null;
        setIsStreaming(false);
      }
    },
    [input, isStreaming, messages, projectContext, ragPayload]
  );

  const stopStreaming = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
  };

  return (
    <>
      {/* Floating Trigger Button */}
      <button
        type="button"
        onClick={openDrawer}
        aria-label="Open AI Assistant Chat (Cmd+J)"
        className="no-print fixed bottom-6 right-6 z-40 group inline-flex items-center gap-2.5 rounded-full px-5 py-3 text-sm font-semibold text-white cursor-pointer select-none
          bg-[linear-gradient(135deg,_#2563eb_0%,_#4f46e5_100%)]
          shadow-[0_4px_24px_-4px_rgba(37,99,235,0.55),_0_0_0_1px_rgba(37,99,235,0.18)]
          transition-all duration-200 ease-out
          hover:shadow-[0_8px_32px_-4px_rgba(79,70,229,0.65),_0_0_0_1px_rgba(79,70,229,0.25)]
          hover:scale-[1.04] hover:brightness-110
          active:scale-[0.97] active:brightness-95
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2"
      >
        {/* Animated shimmer layer */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full overflow-hidden before:absolute before:inset-0 before:translate-x-[-110%] before:bg-[linear-gradient(105deg,transparent_40%,rgba(255,255,255,0.18)_50%,transparent_60%)] before:transition-transform before:duration-700 group-hover:before:translate-x-[110%]"
        />
        <Sparkles className="relative h-4 w-4 drop-shadow-sm transition-transform duration-200 group-hover:rotate-12" />
        <span className="relative tracking-[-0.01em]">Ask DPR-IQ</span>
        <kbd className="relative hidden sm:inline-flex items-center gap-0.5 rounded-md bg-white/15 border border-white/20 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white/80 shadow-inner backdrop-blur-sm">
          ⌘J
        </kbd>
      </button>

      {/* Top-Layer Right-Side Slide-Over Drawer (Non-modal popover) */}
      <dialog
        ref={dialogRef}
        popover="manual"
        aria-labelledby="ai-assistant-title"
        className="ai-drawer-popover shadow-2xl no-print"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="ai-assistant-title"
                className="font-display text-sm font-semibold text-foreground"
              >
                DPR-IQ Assistant
              </h2>
              <p className="text-[11px] text-muted">
                Contextual RAG · Document &amp; IRC Citations
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                title="Clear conversation"
                aria-label="Clear conversation"
                className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-foreground transition-colors cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void closeDrawer()}
              aria-label="Close AI Assistant"
              className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-foreground transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Project Context Bar */}
        <div className="border-b border-border bg-surface-2/60 px-5 py-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="relative flex-1 min-w-0">
              <select
                aria-label="Select project context"
                value={selectedProjectId}
                onChange={(e) => {
                  setSelectedProjectId(e.target.value);
                  setMessages([]);
                }}
                className="w-full appearance-none rounded-lg border border-border bg-surface py-1.5 pl-2.5 pr-7 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 truncate cursor-pointer"
              >
                {projects.length === 0 ? (
                  <option value="">No projects found</option>
                ) : (
                  projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.highwayCode} — {p.name}
                    </option>
                  ))
                )}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-muted shrink-0">
              {contextLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              ) : (
                <span className="rounded-md border border-border bg-surface px-2 py-1 font-mono text-[10px]">
                  {documents.length} docs · {observations.length} obs
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col justify-center py-6">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary border border-primary/20">
                <Bot className="h-6 w-6" />
              </div>
              <h3 className="text-center font-display text-sm font-semibold text-foreground">
                Ask anything about your DPR package
              </h3>
              <p className="mt-1.5 text-center text-xs text-muted max-w-[300px] mx-auto leading-relaxed">
                Grounded in {extractedData.length} AI-extracted documents and{" "}
                {observations.length} IRC validation observations. Every answer
                cites its source document &amp; page.
              </p>

              <div className="mt-6 space-y-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  Suggested Questions
                </p>
                {DEMO_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    disabled={!selectedProjectId || contextLoading}
                    className="w-full rounded-xl border border-border bg-surface-2/60 px-3.5 py-2.5 text-left text-xs font-medium text-foreground hover:border-primary/40 hover:bg-primary/5 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    “{prompt}”
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const citations =
                msg.role === "assistant" ? extractCitations(msg.content) : [];
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      msg.role === "user"
                        ? "bg-primary text-white rounded-br-sm"
                        : "border border-border bg-surface-2/70 text-foreground rounded-bl-sm space-y-1.5"
                    }`}
                  >
                    {msg.role === "user" ? (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    ) : msg.content ? (
                      <>
                        <div className="space-y-1">
                          {renderFormattedText(msg.content)}
                        </div>
                        {citations.length > 0 && (
                          <div className="mt-2.5 pt-2 border-t border-border/70 flex flex-wrap gap-1.5">
                            {citations.map((cite) => (
                              <span
                                key={cite}
                                className="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-0.5 text-[10px] font-mono text-primary border border-border"
                              >
                                <FileText className="h-2.5 w-2.5 shrink-0" />
                                <span className="truncate max-w-[220px]">
                                  {cite}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-muted">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                        Analyzing project context…
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="border-t border-border bg-surface p-4 shrink-0"
        >
          <div className="flex items-end gap-2 rounded-xl border border-border bg-surface-2/60 p-2 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/20">
            <textarea
              ref={inputRef}
              autoFocus
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder={
                selectedProject
                  ? `Ask about ${selectedProject.highwayCode} documents, chainages, or IRC checks…`
                  : "Select a project to start asking questions…"
              }
              disabled={!selectedProjectId}
              className="flex-1 resize-none bg-transparent px-1.5 py-1 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50"
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={stopStreaming}
                aria-label="Stop generating"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-500/15 text-red-500 hover:bg-red-500/25 transition-colors cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim() || !selectedProjectId || contextLoading}
                aria-label="Send message"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-white hover:bg-primary-hover disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
            <span>Enter to send · Shift+Enter for newline · Esc to close</span>
            {activeProvider && (
              <span className="font-mono uppercase">
                {activeProvider === "gemini"
                  ? "Gemini 2.0 Flash"
                  : activeProvider === "groq"
                    ? "Groq Fallback"
                    : "Local RAG"}
              </span>
            )}
          </div>
        </form>
      </dialog>
    </>
  );
}
