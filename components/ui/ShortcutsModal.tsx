"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Keyboard, X } from "lucide-react";

const SHORTCUT_ITEMS = [
  { keys: ["⌘", "K"], desc: "Open Command Palette (projects, observations, docs)" },
  { keys: ["⌘", "J"], desc: "Toggle DPR-IQ AI Assistant Chat" },
  { keys: ["R"], desc: "Run AI Validation (or jump to Validation)" },
  { keys: ["F"], desc: "Focus search / observation filter" },
  { keys: ["E"], desc: "Export Report / Observations" },
  { keys: ["?"], desc: "Show or hide this shortcuts guide" },
  { keys: ["Esc"], desc: "Close open modal, palette, or drawer" },
];

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    target.isContentEditable
  );
}

export function ShortcutsModal() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const onOpenEvent = () => setOpen(true);
    window.addEventListener("dpr-iq:open-shortcuts", onOpenEvent);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        setOpen(false);
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      if (e.key === "?") {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        if (pathname.includes("/validation")) {
          window.dispatchEvent(new CustomEvent("dpr-iq:run-validation"));
        } else {
          router.push("/validation");
        }
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        const dispatched = window.dispatchEvent(
          new CustomEvent("dpr-iq:focus-filter", { cancelable: true })
        );
        // If no local filter handled it, open Command Palette
        if (dispatched) {
          const filterInput = document.querySelector<HTMLInputElement>(
            'input[placeholder*="Search" i], input[placeholder*="Filter" i]'
          );
          if (filterInput) {
            filterInput.focus();
          } else {
            window.dispatchEvent(new CustomEvent("dpr-iq:open-command"));
          }
        }
      } else if (e.key.toLowerCase() === "e") {
        e.preventDefault();
        if (pathname.startsWith("/reports")) {
          window.dispatchEvent(new CustomEvent("dpr-iq:export-report"));
        } else {
          router.push("/reports");
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("dpr-iq:open-shortcuts", onOpenEvent);
    };
  }, [open, pathname, router]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 no-print"
      onClick={() => setOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
              <Keyboard className="h-4 w-4" />
            </div>
            <h2
              id="shortcuts-modal-title"
              className="font-display text-sm font-semibold text-foreground"
            >
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close shortcuts modal"
            className="rounded-lg p-1 text-muted hover:bg-surface-2 hover:text-foreground transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="divide-y divide-border/70">
          {SHORTCUT_ITEMS.map((item) => (
            <div
              key={item.desc}
              className="flex items-center justify-between gap-4 py-2.5 text-xs"
            >
              <span className="text-muted">{item.desc}</span>
              <span className="inline-flex items-center gap-1 shrink-0">
                {item.keys.map((k) => (
                  <kbd
                    key={k}
                    className="rounded-md border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground"
                  >
                    {k}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
