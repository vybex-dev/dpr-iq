"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, FileText, FolderKanban } from "lucide-react";
import { SegmentedControl, SpotlightCard } from "@/components/ui/MotionPrimitives";
import { SeverityBadge } from "@/components/validation/SeverityBadge";
import type { Observation, Project } from "@/lib/types";

interface FindingsTableCardProps {
  observations: Observation[];
  projects: Project[];
}

export function FindingsTableCard({
  observations,
  projects,
}: FindingsTableCardProps) {
  const [tab, setTab] = useState<"findings" | "corridors">("findings");

  const topFindings = [...observations]
    .sort((a, b) => {
      const order = { critical: 0, major: 1, minor: 2, advisory: 3 };
      return order[a.severity] - order[b.severity];
    })
    .slice(0, 5);

  return (
    <SpotlightCard spotlight={false} className="flex flex-col h-full">
      <div className="px-5 py-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-bold text-foreground">
            Audit Register
          </h2>
          <p className="text-[11px] text-muted mt-0.5">
            Priority IRC discrepancies & active highway corridors
          </p>
        </div>

        <SegmentedControl
          layoutId="dashboard-register-tabs"
          value={tab}
          onChange={setTab}
          options={[
            { value: "findings", label: "Findings", count: observations.length },
            { value: "corridors", label: "Corridors", count: projects.length },
          ]}
        />
      </div>

      <div className="flex-1 overflow-x-auto">
        {tab === "findings" ? (
          topFindings.length === 0 ? (
            <div className="px-5 py-14 text-center text-xs text-muted">
              No findings flagged yet. Run validation on a project to populate
              the audit register.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border/70 text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                  <th className="py-2.5 pl-5 pr-3 font-semibold">Severity</th>
                  <th className="py-2.5 px-3 font-semibold">Observation</th>
                  <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">
                    Source
                  </th>
                  <th className="py-2.5 pl-3 pr-5 text-right font-semibold">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 text-xs">
                {topFindings.map((obs) => (
                  <tr
                    key={obs.id}
                    className="hover:bg-surface-2/50 transition-colors"
                  >
                    <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                      <SeverityBadge severity={obs.severity} />
                    </td>
                    <td className="py-3 px-3 max-w-[260px]">
                      <Link
                        href={`/projects/${obs.projectId}/validation`}
                        className="font-semibold text-foreground hover:text-primary transition-colors line-clamp-1"
                      >
                        {obs.title}
                      </Link>
                      {obs.codeReference && (
                        <p className="text-[11px] font-mono text-muted-foreground truncate mt-0.5">
                          {obs.codeReference}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 hidden sm:table-cell text-muted max-w-[160px]">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <FileText className="h-3 w-3 shrink-0" />
                        <span className="truncate">{obs.sourceDoc}</span>
                      </span>
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-surface-2 text-muted border border-border/70">
                        {obs.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : projects.length === 0 ? (
          <div className="px-5 py-14 text-center text-xs text-muted">
            No highway corridors created yet.
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border/70 text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                <th className="py-2.5 pl-5 pr-3 font-semibold">Corridor</th>
                <th className="py-2.5 px-3 font-semibold">Project</th>
                <th className="py-2.5 px-3 font-semibold text-right">Docs</th>
                <th className="py-2.5 pl-3 pr-5 text-right font-semibold">
                  Score
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 text-xs">
              {projects.slice(0, 5).map((p) => (
                <tr
                  key={p.id}
                  className="hover:bg-surface-2/50 transition-colors"
                >
                  <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-mono font-semibold text-[11px] bg-surface-2 text-foreground border border-border">
                      <FolderKanban className="h-3 w-3 text-primary" />
                      {p.highwayCode}
                    </span>
                  </td>
                  <td className="py-3 px-3 max-w-[240px]">
                    <Link
                      href={`/projects/${p.id}`}
                      className="font-semibold text-foreground hover:text-primary transition-colors line-clamp-1"
                    >
                      {p.name}
                    </Link>
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums text-muted">
                    {p.documentCount}
                  </td>
                  <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      {p.consistencyScore > 0 ? `${p.consistencyScore}%` : "—"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="px-5 py-3 border-t border-border/70 flex items-center justify-between text-xs">
        <span className="text-muted">
          {tab === "findings"
            ? `Showing top ${topFindings.length} of ${observations.length} findings`
            : `${projects.length} active corridor${projects.length === 1 ? "" : "s"}`}
        </span>
        <Link
          href={tab === "findings" ? "/validation" : "/projects"}
          className="inline-flex items-center gap-1 text-primary hover:text-primary-hover font-semibold"
        >
          View all
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </SpotlightCard>
  );
}
