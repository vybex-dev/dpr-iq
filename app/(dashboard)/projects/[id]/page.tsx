"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  FileText,
  CheckSquare,
  BarChart3,
  Loader2,
  AlertTriangle,
  Sparkles,
  Map as MapIcon,
} from "lucide-react";
import { useAuthContext } from "@/components/providers/AuthProvider";
import {
  getProject,
  getProjectDocuments,
  deleteDocumentRecord,
} from "@/lib/firebase/firestore";
import { deleteStorageFile } from "@/lib/firebase/storage";
import { UploadZone } from "@/components/documents/UploadZone";
import { DocumentList } from "@/components/documents/DocumentList";
import { AlignmentMap } from "@/components/map/AlignmentMap";
import type { Project, ProjectDocument } from "@/lib/types";

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const { user } = useAuthContext();

  const [project, setProject] = useState<Project | null>(null);
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"documents" | "map">("documents");

  useEffect(() => {
    if (!user || !projectId) return;
    let active = true;
    setLoading(true);

    Promise.all([
      getProject(projectId),
      getProjectDocuments(projectId, user.uid),
    ])
      .then(([proj, docs]) => {
        if (!active) return;
        setProject(proj);
        setDocuments(docs);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, projectId]);

  const handleDocAdded = useCallback((doc: ProjectDocument) => {
    setDocuments((prev) => [doc, ...prev]);
    setProject((prev) =>
      prev ? { ...prev, documentCount: prev.documentCount + 1 } : prev
    );
  }, []);

  const handleDocUpdated = useCallback((doc: ProjectDocument) => {
    setDocuments((prev) => prev.map((d) => (d.id === doc.id ? doc : d)));
  }, []);

  const handleDocDelete = useCallback(async (doc: ProjectDocument) => {
    await deleteStorageFile(doc.storagePath);
    await deleteDocumentRecord(doc.id, doc.projectId, doc.ownerId);
    setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
    setProject((prev) =>
      prev
        ? { ...prev, documentCount: Math.max(0, prev.documentCount - 1) }
        : prev
    );
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-muted">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-400 mr-2" />
        <span className="text-sm">Loading project workspace…</span>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="max-w-3xl mx-auto py-20 text-center space-y-4">
        <h2 className="text-lg font-bold text-foreground">Project not found</h2>
        <Link
          href="/projects"
          className="inline-flex items-center gap-2 text-sm text-indigo-400 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Projects
        </Link>
      </div>
    );
  }

  const totalPages = documents.reduce((acc, d) => acc + (d.pageCount ?? 0), 0);
  const readyCount = documents.filter((d) => d.status === "ready").length;

  return (
    <div className="max-w-7xl mx-auto space-y-6 animate-fade-in">
      {/* Breadcrumb + Title */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/projects"
            className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-foreground mb-2 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Projects
          </Link>
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/25">
              {project.highwayCode}
            </span>
            <h1 className="text-2xl font-bold text-foreground">
              {project.name}
            </h1>
          </div>
          {project.description && (
            <p className="text-sm text-muted mt-1">{project.description}</p>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href={`/projects/${project.id}/documents`}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-border bg-surface text-xs font-semibold text-foreground hover:bg-surface-2 transition-colors"
          >
            <FileText className="h-4 w-4 text-blue-400" />
            Documents
          </Link>
          <Link
            href={`/projects/${project.id}/validation`}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white text-xs font-semibold shadow-glow hover:opacity-95 transition-all"
          >
            <Sparkles className="h-4 w-4" />
            Run AI Validation
          </Link>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Documents</span>
            <FileText className="h-4 w-4 text-blue-400" />
          </div>
          <p className="text-2xl font-bold text-foreground mt-1">
            {documents.length}
          </p>
          <p className="text-[11px] text-muted mt-0.5">
            {readyCount} parsed & ready
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Pages Indexed</span>
            <BarChart3 className="h-4 w-4 text-indigo-400" />
          </div>
          <p className="text-2xl font-bold text-foreground mt-1">
            {totalPages}
          </p>
          <p className="text-[11px] text-muted mt-0.5">Extracted text chunks</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Observations</span>
            <AlertTriangle className="h-4 w-4 text-orange-400" />
          </div>
          <p className="text-2xl font-bold text-foreground mt-1">
            {project.observationCount}
          </p>
          <p className="text-[11px] text-muted mt-0.5">Phase 4 validation</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Consistency</span>
            <CheckSquare className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-foreground mt-1">
            {project.consistencyScore ? `${project.consistencyScore}%` : "—"}
          </p>
          <p className="text-[11px] text-muted mt-0.5">Cross-doc score</p>
        </div>
      </div>

      {/* Tab Switcher */}
      <div
        role="tablist"
        aria-label="Project sections"
        className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface-2 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "documents"}
          onClick={() => setActiveTab("documents")}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === "documents"
              ? "bg-surface text-foreground shadow-sm"
              : "text-muted hover:text-foreground"
          }`}
        >
          <FileText className="h-3.5 w-3.5 text-primary" />
          Documents ({documents.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "map"}
          onClick={() => setActiveTab("map")}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === "map"
              ? "bg-surface text-foreground shadow-sm"
              : "text-muted hover:text-foreground"
          }`}
        >
          <MapIcon className="h-3.5 w-3.5 text-primary" />
          Map View
        </button>
      </div>

      {activeTab === "map" ? (
        <AlignmentMap projectId={project.id} />
      ) : (
        <>
          {/* Upload & Document List */}
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-foreground">
              Upload & Parse DPR Documents
            </h2>
            <UploadZone
              projectId={project.id}
              onDocumentAdded={handleDocAdded}
              onDocumentUpdated={handleDocUpdated}
            />
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">
              Project Documents ({documents.length})
            </h2>
            <DocumentList
              documents={documents}
              onDelete={handleDocDelete}
              onUpdated={handleDocUpdated}
            />
          </div>
        </>
      )}
    </div>
  );
}
