"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  FolderKanban,
  FileText,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  Upload,
  ShieldCheck,
  BarChart3,
} from "lucide-react";
import { useAuthContext } from "@/components/providers/AuthProvider";
import {
  getUserProjects,
  getUserDocuments,
  getUserObservations,
} from "@/lib/firebase/firestore";
import { StatsCard } from "@/components/dashboard/StatsCard";
import { SeverityChart } from "@/components/dashboard/SeverityChart";
import { DocumentCoverageChart } from "@/components/dashboard/DocumentCoverageChart";
import { ActivityFeed } from "@/components/dashboard/ActivityFeed";
import { ProjectCard } from "@/components/projects/ProjectCard";
import { APPLE_SPRING, SpotlightCard } from "@/components/ui/MotionPrimitives";
import type { Observation, Project, ProjectDocument, Severity } from "@/lib/types";

function QuickAction({
  icon: Icon,
  title,
  desc,
  href,
  delay,
}: {
  icon: React.ElementType;
  title: string;
  desc: string;
  href: string;
  delay: number;
}) {
  return (
    <SpotlightCard
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...APPLE_SPRING, delay }}
      className="group"
    >
      <Link
        href={href}
        className="flex items-center gap-3.5 p-4 hover:bg-surface-2/40 transition-colors"
      >
        <div className="h-9 w-9 rounded-xl bg-surface-2 border border-border/70 flex items-center justify-center shrink-0 group-hover:border-primary/30 transition-colors">
          <Icon className="h-4 w-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-foreground">{title}</p>
          <p className="text-[11px] text-muted mt-0.5 truncate">{desc}</p>
        </div>
        <ArrowRight className="h-3.5 w-3.5 text-muted group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0" />
      </Link>
    </SpotlightCard>
  );
}

export default function DashboardPage() {
  const { user } = useAuthContext();
  const firstName = user?.displayName?.split(" ")[0] ?? "there";

  const [projects, setProjects] = useState<Project[]>([]);
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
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
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const severityCounts = useMemo(() => {
    const counts: Record<Severity, number> = {
      critical: 0,
      major: 0,
      minor: 0,
      advisory: 0,
    };
    for (const o of observations) {
      counts[o.severity] = (counts[o.severity] ?? 0) + 1;
    }
    return counts;
  }, [observations]);

  const extractedDocsCount = documents.filter(
    (d) => d.status === "extracted"
  ).length;

  const avgConsistency = useMemo(() => {
    const scored = projects.filter((p) => p.consistencyScore > 0);
    if (scored.length === 0) return null;
    const sum = scored.reduce((acc, p) => acc + p.consistencyScore, 0);
    return Math.round(sum / scored.length);
  }, [projects]);

  return (
    <div className="max-w-7xl mx-auto space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">
            Welcome back, {firstName}
          </h1>
          <p className="text-sm text-muted mt-1">
            Overview of NHAI DPR review corridors, schedule coverage, and IRC
            validation telemetry.
          </p>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={APPLE_SPRING}
          className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-border bg-surface shadow-subtle text-xs text-muted font-medium"
        >
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Gemini 2.0 Flash + Groq</span>
          <span className="text-border">|</span>
          <span className="font-mono text-[11px] text-foreground font-semibold">
            READY
          </span>
        </motion.div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard
          title="Total Projects"
          value={loading ? "—" : projects.length}
          icon={<FolderKanban className="h-4 w-4 text-primary" />}
          change={{
            value: `${projects.filter((p) => p.status === "done").length} done`,
            direction: "up",
            label: "Active corridors",
          }}
          delay={0}
        />
        <StatsCard
          title="Documents Uploaded"
          value={loading ? "—" : documents.length}
          icon={<FileText className="h-4 w-4 text-primary" />}
          change={{
            value: `${extractedDocsCount} extracted`,
            direction: "up",
            label: "Parsed & indexed",
          }}
          delay={0.04}
        />
        <StatsCard
          title="Issues Flagged"
          value={loading ? "—" : observations.length}
          icon={<AlertTriangle className="h-4 w-4 text-orange-500" />}
          change={{
            value: `${severityCounts.critical} critical`,
            direction: severityCounts.critical > 0 ? "down" : "neutral",
            label: "Open findings",
          }}
          delay={0.08}
        />
        <StatsCard
          title="Avg Consistency"
          value={
            loading ? "—" : avgConsistency !== null ? avgConsistency : "—"
          }
          suffix={avgConsistency !== null && !loading ? "%" : ""}
          icon={<TrendingUp className="h-4 w-4 text-emerald-500" />}
          change={{
            value: avgConsistency !== null ? "IRC + Schedule" : "Pending",
            direction: "up",
            label: "Compliance index",
          }}
          delay={0.12}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SeverityChart counts={severityCounts} />
        <DocumentCoverageChart documents={documents} />
      </div>

      {/* Recent Projects */}
      {projects.length > 0 && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-foreground">
              Recent Projects
            </h2>
            <Link
              href="/projects"
              className="inline-flex items-center gap-1 text-xs text-primary hover:text-primary-hover font-medium transition-colors"
            >
              All projects
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.slice(0, 3).map((p, idx) => (
              <ProjectCard key={p.id} project={p} index={idx} />
            ))}
          </div>
        </div>
      )}

      {/* Quick Actions + Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 space-y-3">
          <h2 className="font-display text-sm font-semibold text-foreground">
            Quick Actions
          </h2>
          <QuickAction
            icon={FolderKanban}
            title="New DPR Project"
            desc="Create a highway corridor workspace"
            href="/projects"
            delay={0.14}
          />
          <QuickAction
            icon={Upload}
            title="Upload Schedules & PDFs"
            desc="Parse DPR, Schedules A–D & BOQ"
            href="/documents"
            delay={0.18}
          />
          <QuickAction
            icon={ShieldCheck}
            title="Run Validation Pipeline"
            desc="Stream live IRC & cross-doc checks"
            href="/validation"
            delay={0.22}
          />
          <QuickAction
            icon={BarChart3}
            title="Generate Audit Report"
            desc="Export NHAI-formatted PDF & MD"
            href="/reports"
            delay={0.26}
          />
        </div>

        <div className="lg:col-span-2">
          <ActivityFeed
            projects={projects}
            documents={documents}
            observations={observations}
          />
        </div>
      </div>
    </div>
  );
}
