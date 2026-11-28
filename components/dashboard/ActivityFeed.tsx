"use client";

import Link from "next/link";
import {
  Clock,
  FolderKanban,
  FileText,
  AlertTriangle,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import type { Observation, Project, ProjectDocument } from "@/lib/types";
import { APPLE_SPRING, SpotlightCard } from "@/components/ui/MotionPrimitives";

interface ActivityFeedProps {
  projects: Project[];
  documents: ProjectDocument[];
  observations: Observation[];
}

interface ActivityEntry {
  id: string;
  icon: React.ElementType;
  iconColor: string;
  iconBg: string;
  title: string;
  desc: string;
  date: Date;
}

function formatRelativeTime(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function ActivityFeed({
  projects,
  documents,
  observations,
}: ActivityFeedProps) {
  const entries: ActivityEntry[] = [];

  for (const p of projects.slice(0, 4)) {
    entries.push({
      id: `proj_${p.id}`,
      icon: FolderKanban,
      iconColor: "text-primary",
      iconBg: "bg-primary/10",
      title: `Project: ${p.highwayCode}`,
      desc: p.name,
      date: p.createdAt,
    });
  }

  for (const d of documents.slice(0, 5)) {
    entries.push({
      id: `doc_${d.id}`,
      icon: d.status === "extracted" ? Sparkles : FileText,
      iconColor:
        d.status === "extracted"
          ? "text-emerald-600 dark:text-emerald-400"
          : "text-primary",
      iconBg:
        d.status === "extracted" ? "bg-emerald-500/10" : "bg-primary/10",
      title:
        d.status === "extracted"
          ? "AI intelligence extracted"
          : "Document uploaded",
      desc: d.fileName,
      date: d.extractedAt ?? d.uploadedAt,
    });
  }

  for (const o of observations
    .filter((x) => x.severity === "critical" || x.severity === "major")
    .slice(0, 4)) {
    entries.push({
      id: `obs_${o.id}`,
      icon: AlertTriangle,
      iconColor:
        o.severity === "critical"
          ? "text-red-600 dark:text-red-400"
          : "text-orange-600 dark:text-orange-400",
      iconBg:
        o.severity === "critical" ? "bg-red-500/10" : "bg-orange-500/10",
      title: `${o.severity.toUpperCase()} issue flagged`,
      desc: o.title,
      date: o.createdAt,
    });
  }

  const sorted = entries
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, 6);

  return (
    <SpotlightCard
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={APPLE_SPRING}
      spotlight={false}
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-muted" />
          <h2 className="text-sm font-semibold text-foreground">
            Recent Activity
          </h2>
        </div>
        <Link
          href="/projects"
          className="inline-flex items-center gap-1 text-xs text-primary hover:text-primary-hover font-medium transition-colors"
        >
          View projects
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      {sorted.length === 0 ? (
        <div className="px-5 py-12 text-center text-xs text-muted">
          No activity yet. Create a project and upload DPR documents to see live
          updates here.
        </div>
      ) : (
        <div className="divide-y divide-border/70">
          {sorted.map((item) => (
            <div
              key={item.id}
              className="flex items-start gap-3.5 px-5 py-3.5 hover:bg-surface-2/50 transition-colors"
            >
              <div
                className={`h-8 w-8 rounded-xl ${item.iconBg} flex items-center justify-center shrink-0 mt-0.5`}
              >
                <item.icon className={`h-4 w-4 ${item.iconColor}`} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-foreground">
                  {item.title}
                </p>
                <p className="text-xs text-muted mt-0.5 truncate">{item.desc}</p>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-muted-foreground whitespace-nowrap mt-0.5">
                {formatRelativeTime(item.date)}
              </span>
            </div>
          ))}
        </div>
      )}
    </SpotlightCard>
  );
}
