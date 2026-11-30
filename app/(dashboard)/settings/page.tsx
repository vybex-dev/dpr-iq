"use client";

import { Sparkles, User, Palette } from "lucide-react";
import { useAuthContext } from "@/components/providers/AuthProvider";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

export default function SettingsPage() {
  const { user } = useAuthContext();

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Settings</h1>
        <p className="text-sm text-muted mt-1">
          Manage your DPR-IQ workspace and AI engine preferences.
        </p>
      </div>

      {/* Account */}
      <div className="rounded-xl border border-border bg-surface p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="h-11 w-11 rounded-full bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center">
            <User className="h-5 w-5 text-indigo-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">
              {user?.displayName || "Authenticated User"}
            </p>
            <p className="text-xs text-muted">{user?.email || "—"}</p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
          Google Sign-In Active
        </span>
      </div>

      {/* Appearance */}
      <div className="rounded-xl border border-border bg-surface p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="h-10 w-10 rounded-lg bg-violet-500/10 border border-violet-500/25 flex items-center justify-center">
            <Palette className="h-5 w-5 text-violet-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Appearance</p>
            <p className="text-xs text-muted">
              Switch between Light and Dark AI workspace themes
            </p>
          </div>
        </div>
        <ThemeToggle />
      </div>

      {/* AI Engine */}
      <div className="rounded-xl border border-border bg-surface p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-400" />
          <h2 className="text-sm font-semibold text-foreground">
            AI Pipeline Configuration
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border border-border bg-background p-3.5">
            <p className="font-semibold text-foreground">Primary LLM</p>
            <p className="text-indigo-400 mt-0.5">
              Google Gemini (
              {process.env.NEXT_PUBLIC_GEMINI_MODEL ?? "gemini-3.8-flash"})
            </p>
            <p className="text-muted mt-1">
              Structured JSON extraction &amp; IRC technical auditing
            </p>
          </div>
          <div className="rounded-lg border border-border bg-background p-3.5">
            <p className="font-semibold text-foreground">Automatic Fallback</p>
            <p className="text-violet-400 mt-0.5">
              Groq Qwen (
              {process.env.NEXT_PUBLIC_GROQ_MODEL ?? "qwen/qwen3.8-27b"})
            </p>
            <p className="text-muted mt-1">
              High-speed Qwen failover + deterministic IRC rule checks
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
