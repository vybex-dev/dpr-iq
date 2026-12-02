"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { signInWithGoogle, signInAsDemo } from "@/lib/firebase/auth";
import { useAuthContext } from "@/components/providers/AuthProvider";
import { APPLE_SPRING, APPLE_SHEET_SPRING } from "@/components/ui/MotionPrimitives";
import {
  FileText,
  CheckCircle2,
  Zap,
  ShieldCheck,
  Loader2,
  AlertCircle,
  Compass,
  ArrowUpRight,
  PlayCircle,
} from "lucide-react";

const FEATURES = [
  {
    icon: FileText,
    title: "Multi-Document Intelligence",
    desc: "Ingests DPRs, Schedules A–D, BOQs, and KMZ/KML alignment files in one pass.",
  },
  {
    icon: CheckCircle2,
    title: "Evidence-Linked Findings",
    desc: "Every observation cites its exact source document, page, table, and IRC clause.",
  },
  {
    icon: Zap,
    title: "Real-Time Streaming Validation",
    desc: "Live SSE pipeline cross-checking chainages, structures, and quantities.",
  },
  {
    icon: ShieldCheck,
    title: "IRC & MoRTH Compliance",
    desc: "Automated verification against IRC:73, IRC:38, and IRC:SP:84 standards.",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { user, loading } = useAuthContext();
  const [signing, setSigning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [user, loading, router]);

  async function handleGoogleSignIn() {
    setSigning(true);
    setError(null);
    try {
      await signInWithGoogle();
      router.replace("/");
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Sign in failed. Please try again.";
      setError(msg);
    } finally {
      setSigning(false);
    }
  }

  async function handleDemoSignIn() {
    setSigning(true);
    setError(null);
    try {
      await signInAsDemo();
      router.replace("/projects");
    } catch (err: unknown) {
      const code = (err as { code?: string }).code;
      setError(
        code === "auth/operation-not-allowed"
          ? "Demo access needs the Email/Password provider enabled in Firebase Authentication."
          : err instanceof Error
            ? err.message
            : "Demo sign in failed. Please try again."
      );
    } finally {
      setSigning(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-dvh items-center justify-center bg-canvas">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh w-full p-4 lg:p-6 gap-6">
      {/* ── Left panel: Editorial Architectural Showcase ── */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={APPLE_SHEET_SPRING}
        className="hidden lg:flex flex-col justify-between w-[52%] rounded-3xl bg-[#0B0F19] text-white p-11 relative overflow-hidden border border-white/10"
      >
        {/* Subtle top radial spotlight */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full opacity-25"
          style={{
            background:
              "radial-gradient(circle, rgba(59,130,246,0.45) 0%, transparent 70%)",
          }}
        />

        <div className="relative z-10 space-y-12">
          {/* Brand */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-xl bg-white text-[#0B0F19] flex items-center justify-center">
                <Compass className="h-4.5 w-4.5 stroke-[2.2]" />
              </div>
              <span className="font-display text-lg font-bold tracking-tight">
                DPR-IQ
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[11px] font-mono bg-white/10 text-white/80 border border-white/10">
              NHAI · TECHNICAL AUDIT
            </span>
          </div>

          {/* Headline */}
          <div className="space-y-4 max-w-lg">
            <h1 className="font-display text-4xl font-bold leading-[1.12] tracking-tight">
              Precision DPR review for National Highway corridors.
            </h1>
            <p className="text-sm text-white/65 leading-relaxed">
              Every page audited. Every schedule cross-verified. Every finding
              anchored to verifiable engineering evidence.
            </p>
          </div>

          {/* Feature Grid */}
          <div className="grid grid-cols-1 gap-4 pt-2">
            {FEATURES.map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...APPLE_SPRING, delay: 0.08 + i * 0.05 }}
                className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.07]"
              >
                <div className="h-8 w-8 rounded-lg bg-blue-500/15 border border-blue-400/20 flex items-center justify-center shrink-0 mt-0.5">
                  <f.icon className="h-4 w-4 text-blue-400" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">{f.title}</p>
                  <p className="text-xs text-white/55 mt-0.5 leading-relaxed">
                    {f.desc}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>

        {/* Footer telemetry bar */}
        <div className="relative z-10 flex items-center justify-between pt-6 border-t border-white/10 text-xs text-white/55">
          <span className="inline-flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            IRC:73 · IRC:38 · IRC:SP:84 Engine Online
          </span>
          <span className="font-mono text-[11px]">NHAI Hackathon 8.0</span>
        </div>
      </motion.div>

      {/* ── Right panel: Calm Sign-In Surface ── */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...APPLE_SHEET_SPRING, delay: 0.04 }}
        className="flex flex-1 flex-col items-center px-6 pt-12 pb-4"
      >
        <div className="w-full max-w-sm space-y-8 my-auto">
          <div className="lg:hidden flex items-center gap-2.5 justify-center">
            <div className="h-9 w-9 rounded-xl bg-foreground text-background flex items-center justify-center">
              <Compass className="h-4.5 w-4.5 stroke-[2.2]" />
            </div>
            <span className="font-display text-xl font-bold tracking-tight">
              DPR-IQ
            </span>
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-foreground">
              Sign in to workspace
            </h2>
            <p className="text-sm text-muted">
              Access your NHAI project corridors, uploaded schedules, and AI
              audit reports.
            </p>
          </div>

          {error && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={APPLE_SPRING}
              className="flex items-center gap-2.5 rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-xs font-medium text-red-600 dark:text-red-400"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </motion.div>
          )}

          <div className="space-y-3">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={APPLE_SPRING}
              onClick={handleGoogleSignIn}
              disabled={signing}
              className="surface-card group w-full flex items-center justify-between rounded-xl px-4 py-3.5 text-sm font-semibold text-foreground hover:border-primary/40 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              <span className="flex items-center gap-3">
                {signing ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : (
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0">
                    <path
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      fill="#4285F4"
                    />
                    <path
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      fill="#34A853"
                    />
                    <path
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      fill="#FBBC05"
                    />
                    <path
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      fill="#EA4335"
                    />
                  </svg>
                )}
                <span>{signing ? "Signing in…" : "Continue with Google"}</span>
              </span>
              <ArrowUpRight className="h-4 w-4 text-muted group-hover:text-foreground transition-colors" />
            </motion.button>

            <div className="flex items-center gap-3 text-[11px] text-muted">
              <span className="h-px flex-1 bg-border" />
              for judges & reviewers
              <span className="h-px flex-1 bg-border" />
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={APPLE_SPRING}
              onClick={handleDemoSignIn}
              disabled={signing}
              className="w-full flex items-center justify-between rounded-xl bg-primary px-4 py-3.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <PlayCircle className="h-4 w-4" />
                Explore live demo (no login)
              </span>
              <ArrowUpRight className="h-4 w-4" />
            </motion.button>
            <p className="text-[11px] text-muted text-center">
              Opens a shared test workspace preloaded with the NH-753B sample
              project.
            </p>
          </div>

          <p className="text-[11px] text-muted leading-relaxed text-center">
            Secured with Firebase Authentication. Authorized NHAI & consultant
            reviewers only.
          </p>
        </div>

        <footer className="mt-8 w-full max-w-xl border-t border-border pt-3 text-[11px] text-muted flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span>DPR-IQ · NHAI Innovation Hackathon 8.0 · Decision-support prototype</span>
          <a
            href="https://vybex-dev.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            className="whitespace-nowrap hover:opacity-80 transition-opacity"
          >
            Powered by <span className="pbv-wordmark">VYBEX</span>
          </a>
        </footer>
      </motion.div>
    </div>
  );
}
