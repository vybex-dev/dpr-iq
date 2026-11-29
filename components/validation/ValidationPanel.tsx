"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { motion } from "framer-motion";
import {
  Sparkles,
  Loader2,
  Search,
  ShieldCheck,
  AlertCircle,
  FileBarChart2,
} from "lucide-react";
import { useAuthContext } from "@/components/providers/AuthProvider";
import {
  getUserProjects,
  getProjectDocuments,
  getProjectObservations,
  reviewObservation,
  updateObservationStatus,
} from "@/lib/firebase/firestore";
import { useValidationStream } from "@/hooks/useValidationStream";
import { ConsistencyGauge } from "@/components/dashboard/ConsistencyGauge";
import { SeverityChart } from "@/components/dashboard/SeverityChart";
import {
  ObservationCard,
  type ObservationItem,
  type OfficerReviewPayload,
} from "./ObservationCard";
import { EvidenceModal } from "./EvidenceModal";
import {
  APPLE_SPRING,
  SegmentedControl,
  SpotlightCard,
  TactileButton,
} from "@/components/ui/MotionPrimitives";
import type {
  CheckType,
  Observation,
  ObservationStatus,
  Project,
  ProjectDocument,
  Severity,
} from "@/lib/types";

interface ValidationPanelProps {
  initialProjectId?: string;
}

const SEVERITY_ORDER: Record<Severity, number> = {
  critical: 0,
  major: 1,
  minor: 2,
  advisory: 3,
};

export function ValidationPanel({ initialProjectId }: ValidationPanelProps) {
  const { user } = useAuthContext();
  const {
    isRunning,
    progress,
    stageMessage,
    liveObservations,
    savedObservations,
    consistencyScore: streamScore,
    error: streamError,
    startValidation,
  } = useValidationStream();

  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjectId ?? ""
  );
  const [storedObservations, setStoredObservations] = useState<Observation[]>(
    []
  );
  const [projectDocs, setProjectDocs] = useState<ProjectDocument[]>([]);
  const [evidenceObs, setEvidenceObs] = useState<ObservationItem | null>(null);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState<Severity | "all">("all");
  const [checkFilter, setCheckFilter] = useState<CheckType | "all">("all");
  const [docFilter, setDocFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"severity" | "type" | "status">(
    "severity"
  );

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);

    getUserProjects(user.uid)
      .then((list) => {
        if (!active) return;
        setProjects(list);
        if (!initialProjectId && list.length > 0 && !selectedProjectId) {
          setSelectedProjectId(list[0].id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, initialProjectId]);

  useEffect(() => {
    if (!user || !selectedProjectId) {
      setStoredObservations([]);
      setProjectDocs([]);
      return;
    }
    let active = true;
    Promise.all([
      getProjectObservations(selectedProjectId, user.uid),
      getProjectDocuments(selectedProjectId, user.uid),
    ])
      .then(([obs, docs]) => {
        if (!active) return;
        setStoredObservations(obs);
        setProjectDocs(docs);
      })
      .catch(() => {
        if (active) {
          setStoredObservations([]);
          setProjectDocs([]);
        }
      });
    return () => {
      active = false;
    };
  }, [user, selectedProjectId]);

  useEffect(() => {
    if (savedObservations.length > 0) {
      setStoredObservations(savedObservations);
    }
  }, [savedObservations]);

  const activeProject = projects.find((p) => p.id === selectedProjectId);

  const displayObservations: ObservationItem[] = useMemo(() => {
    if (isRunning) return liveObservations;
    if (savedObservations.length > 0) return savedObservations;
    return storedObservations;
  }, [isRunning, liveObservations, savedObservations, storedObservations]);

  const severityCounts = useMemo(() => {
    const counts: Record<Severity, number> = {
      critical: 0,
      major: 0,
      minor: 0,
      advisory: 0,
    };
    for (const o of displayObservations) {
      counts[o.severity] = (counts[o.severity] ?? 0) + 1;
    }
    return counts;
  }, [displayObservations]);

  const computedScore = useMemo(() => {
    if (streamScore !== null) return streamScore;
    if (activeProject?.consistencyScore) return activeProject.consistencyScore;
    if (displayObservations.length === 0) return 100;
    const penalty =
      severityCounts.critical * 12 +
      severityCounts.major * 6 +
      severityCounts.minor * 2 +
      severityCounts.advisory * 0.5;
    return Math.max(15, Math.min(100, Math.round(100 - penalty)));
  }, [streamScore, activeProject, displayObservations.length, severityCounts]);

  const uniqueDocs = useMemo(() => {
    const set = new Set<string>();
    displayObservations.forEach((o) => {
      if (o.sourceDoc) set.add(o.sourceDoc);
    });
    return Array.from(set);
  }, [displayObservations]);

  const filteredObservations = useMemo(() => {
    return displayObservations
      .filter((o) => {
        if (severityFilter !== "all" && o.severity !== severityFilter)
          return false;
        if (checkFilter !== "all" && o.checkType !== checkFilter) return false;
        if (docFilter !== "all" && o.sourceDoc !== docFilter) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          const hay =
            `${o.title} ${o.description} ${o.sourceDoc} ${o.codeReference ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "severity") {
          return SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
        }
        if (sortBy === "type") {
          return a.checkType.localeCompare(b.checkType);
        }
        return (a.status ?? "open").localeCompare(b.status ?? "open");
      });
  }, [
    displayObservations,
    severityFilter,
    checkFilter,
    docFilter,
    search,
    sortBy,
  ]);

  const handleRun = async () => {
    if (!user || !selectedProjectId) return;
    setDocFilter("all");
    toast.info("Running AI validation pipeline…");
    try {
      await startValidation(selectedProjectId, user.uid);
      toast.success("AI validation complete");
    } catch {
      toast.error("Validation pipeline failed");
    }
  };

  useEffect(() => {
    const onRunShortcut = () => {
      if (!isRunning && selectedProjectId) {
        void handleRun();
      }
    };
    window.addEventListener("dpr-iq:run-validation", onRunShortcut);
    return () =>
      window.removeEventListener("dpr-iq:run-validation", onRunShortcut);
  });

  const handleStatusChange = async (
    id: string,
    status: ObservationStatus
  ) => {
    await updateObservationStatus(id, status);
    setStoredObservations((prev) =>
      prev.map((o) => (o.id === id ? { ...o, status } : o))
    );
    toast.success(`Observation marked as ${status}`);
  };

  const handleReview = async (id: string, review: OfficerReviewPayload) => {
    const reviewerName =
      user?.displayName || user?.email || "NHAI Reviewing Officer";
    await reviewObservation(id, {
      ...review,
      reviewerName,
    });
    const reviewedAt = new Date();
    setStoredObservations((prev) =>
      prev.map((o) =>
        o.id === id
          ? {
              ...o,
              ...review,
              reviewerName,
              reviewedAt,
            }
          : o
      )
    );
    toast.success(`Observation ${review.status} by ${reviewerName}`);
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">
            Validation Engine
          </h1>
          <p className="text-sm text-muted mt-1">
            Live IRC code checks, schedule cross-validation, and package
            completeness audits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!initialProjectId && projects.length > 0 && (
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              disabled={isRunning}
              className="h-9 px-3.5 rounded-xl border border-border bg-surface text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.highwayCode} — {p.name}
                </option>
              ))}
            </select>
          )}

          {selectedProjectId && displayObservations.length > 0 && (
            <Link
              href={`/reports?projectId=${selectedProjectId}`}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-border bg-surface text-xs font-semibold text-foreground hover:bg-surface-2 transition-colors shadow-subtle"
            >
              <FileBarChart2 className="h-3.5 w-3.5 text-primary" />
              View Report
            </Link>
          )}

          <TactileButton
            type="button"
            onClick={handleRun}
            disabled={isRunning || !selectedProjectId}
          >
            {isRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {isRunning ? "Validating…" : "Run AI Validation"}
          </TactileButton>
        </div>
      </div>

      {/* Live Streaming Progress */}
      {(isRunning || stageMessage) && (
        <SpotlightCard
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={APPLE_SPRING}
          className="p-4 space-y-2.5 border-primary/30"
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-primary flex items-center gap-2">
              {isRunning && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {stageMessage}
            </span>
            <span className="font-mono tabular-nums text-primary font-semibold">
              {progress}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
            <motion.div
              className="h-full rounded-full bg-primary"
              initial={{ width: 0 }}
              animate={{ width: `${progress}%` }}
              transition={APPLE_SPRING}
            />
          </div>
        </SpotlightCard>
      )}

      {streamError && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-600 dark:text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{streamError}</span>
        </div>
      )}

      {/* Analytics Row */}
      {displayObservations.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <ConsistencyGauge score={computedScore} />
          <SeverityChart counts={severityCounts} />
        </div>
      )}

      {/* Segmented Severity Filter + Secondary Controls */}
      {displayObservations.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl
              layoutId="validation-severity-tabs"
              value={severityFilter}
              onChange={(val) => setSeverityFilter(val)}
              options={[
                { value: "all", label: "All", count: displayObservations.length },
                { value: "critical", label: "Critical", count: severityCounts.critical },
                { value: "major", label: "Major", count: severityCounts.major },
                { value: "minor", label: "Minor", count: severityCounts.minor },
                { value: "advisory", label: "Advisory", count: severityCounts.advisory },
              ]}
            />
          </div>

          <SpotlightCard spotlight={false} className="p-3 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="h-3.5 w-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search findings, IRC clauses, documents…"
                className="w-full h-8.5 pl-8 pr-3 rounded-lg border border-border bg-surface-2/60 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>

            <select
              value={checkFilter}
              onChange={(e) =>
                setCheckFilter(e.target.value as CheckType | "all")
              }
              className="h-8.5 px-3 rounded-lg border border-border bg-surface-2/60 text-xs text-foreground"
            >
              <option value="all">All Check Types</option>
              <option value="technical">Technical / IRC</option>
              <option value="schedule">Schedule Cross-Check</option>
              <option value="completeness">Completeness</option>
              <option value="quantity">Quantity / BOQ</option>
            </select>

            <select
              value={docFilter}
              onChange={(e) => setDocFilter(e.target.value)}
              className="h-8.5 px-3 rounded-lg border border-border bg-surface-2/60 text-xs text-foreground max-w-[200px]"
            >
              <option value="all">All Documents</option>
              {uniqueDocs.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as "severity" | "type" | "status")
              }
              className="h-8.5 px-3 rounded-lg border border-border bg-surface-2/60 text-xs text-foreground"
            >
              <option value="severity">Sort: Severity</option>
              <option value="type">Sort: Check Type</option>
              <option value="status">Sort: Status</option>
            </select>
          </SpotlightCard>
        </div>
      )}

      {/* Observation List */}
      {displayObservations.length === 0 && !isRunning ? (
        <div className="surface-card flex flex-col items-center justify-center py-20 rounded-2xl border border-dashed border-border text-center px-4">
          <div className="h-12 w-12 rounded-2xl bg-surface-2 border border-border flex items-center justify-center mb-4">
            <ShieldCheck className="h-6 w-6 text-primary" />
          </div>
          <h3 className="font-display text-base font-semibold text-foreground mb-1.5">
            {selectedProjectId
              ? "No validation run yet for this project"
              : "No project selected"}
          </h3>
          <p className="text-xs text-muted max-w-md leading-relaxed">
            {selectedProjectId
              ? "Ensure your uploaded DPR documents have completed AI Extraction, then click 'Run AI Validation' to stream IRC and cross-schedule checks."
              : "Create a project and upload DPR documents first."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredObservations.map((obs, idx) => (
            <ObservationCard
              key={obs.id ?? `${obs.title}_${idx}`}
              observation={obs}
              index={idx}
              onStatusChange={handleStatusChange}
              onReview={handleReview}
              onJumpToSource={(item) => setEvidenceObs(item)}
            />
          ))}
        </div>
      )}

      {evidenceObs && (
        <EvidenceModal
          observation={evidenceObs}
          sourceDocument={projectDocs.find(
            (d) =>
              d.fileName.toLowerCase() === evidenceObs.sourceDoc.toLowerCase()
          )}
          onClose={() => setEvidenceObs(null)}
        />
      )}
    </div>
  );
}
