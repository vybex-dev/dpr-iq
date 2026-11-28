"use client";

import Link from "next/link";
import {
  FileText,
  AlertTriangle,
  ArrowRight,
  Clock,
  CheckCircle2,
  Loader2,
  Trash2,
} from "lucide-react";
import type { Project } from "@/lib/types";
import { APPLE_SPRING, SpotlightCard } from "@/components/ui/MotionPrimitives";

interface ProjectCardProps {
  project: Project;
  index?: number;
  onDelete?: (projectId: string) => void;
}

const STATUS_BADGE: Record<
  Project["status"],
  { label: string; className: string; icon: React.ElementType }
> = {
  idle: {
    label: "Ready",
    className: "bg-surface-2 text-muted border-border",
    icon: Clock,
  },
  processing: {
    label: "Analyzing",
    className: "bg-primary/10 text-primary border-primary/25",
    icon: Loader2,
  },
  done: {
    label: "Validated",
    className:
      "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    icon: CheckCircle2,
  },
  error: {
    label: "Attention",
    className:
      "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
    icon: AlertTriangle,
  },
};

export function ProjectCard({
  project,
  index = 0,
  onDelete,
}: ProjectCardProps) {
  const status = STATUS_BADGE[project.status] ?? STATUS_BADGE.idle;
  const StatusIcon = status.icon;

  return (
    <SpotlightCard
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...APPLE_SPRING, delay: Math.min(index * 0.04, 0.24) }}
      className="group p-5 flex flex-col justify-between hover:-translate-y-0.5"
    >
      <div>
        <div className="flex items-start justify-between gap-3 mb-3.5">
          <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold tracking-wide bg-surface-2 text-foreground border border-border">
            {project.highwayCode || "NH"}
          </span>

          <div className="flex items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${status.className}`}
            >
              <StatusIcon
                className={`h-3 w-3 ${
                  project.status === "processing" ? "animate-spin" : ""
                }`}
              />
              {status.label}
            </span>

            {onDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onDelete(project.id);
                }}
                className="p-1.5 rounded-lg text-muted hover:text-red-500 hover:bg-red-500/10 opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                title="Delete project"
                aria-label="Delete project"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <Link href={`/projects/${project.id}`} className="block">
          <h3 className="font-display text-base font-semibold text-foreground group-hover:text-primary transition-colors line-clamp-1">
            {project.name}
          </h3>
          <p className="text-xs text-muted mt-1 line-clamp-2 min-h-[2rem] leading-relaxed">
            {project.description || "No scope description provided."}
          </p>
        </Link>
      </div>

      <div className="mt-5 pt-3.5 border-t border-border/70 flex items-center justify-between text-xs text-muted">
        <div className="flex items-center gap-3.5 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5 text-muted-foreground" />
            <strong className="text-foreground font-semibold">
              {project.documentCount}
            </strong>
            docs
          </span>
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-muted-foreground" />
            <strong className="text-foreground font-semibold">
              {project.observationCount}
            </strong>
            issues
          </span>
          {project.consistencyScore > 0 && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold text-[11px]">
              {project.consistencyScore}%
            </span>
          )}
        </div>

        <Link
          href={`/projects/${project.id}`}
          className="inline-flex items-center gap-1 text-primary font-semibold group-hover:translate-x-0.5 transition-transform"
        >
          Open
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </SpotlightCard>
  );
}
