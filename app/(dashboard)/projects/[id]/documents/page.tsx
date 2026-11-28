"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useAuthContext } from "@/components/providers/AuthProvider";
import {
  getProject,
  getProjectDocuments,
  deleteDocumentRecord,
} from "@/lib/firebase/firestore";
import { deleteStorageFile } from "@/lib/firebase/storage";
import { UploadZone } from "@/components/documents/UploadZone";
import { DocumentList } from "@/components/documents/DocumentList";
import type { Project, ProjectDocument } from "@/lib/types";

export default function ProjectDocumentsPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const { user } = useAuthContext();

  const [project, setProject] = useState<Project | null>(null);
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [loading, setLoading] = useState(true);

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
  }, []);

  const handleDocUpdated = useCallback((doc: ProjectDocument) => {
    setDocuments((prev) => prev.map((d) => (d.id === doc.id ? doc : d)));
  }, []);

  const handleDocDelete = useCallback(async (doc: ProjectDocument) => {
    await deleteStorageFile(doc.storagePath);
    await deleteDocumentRecord(doc.id, doc.projectId, doc.ownerId);
    setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
  }, []);

  return (
    <div className="max-w-7xl mx-auto space-y-6 animate-fade-in">
      <div>
        <Link
          href={`/projects/${projectId}`}
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-foreground mb-2 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {project?.highwayCode || "Project"}
        </Link>
        <h1 className="text-2xl font-bold text-foreground">
          {project ? `${project.name} — Documents` : "Project Documents"}
        </h1>
        <p className="text-sm text-muted mt-1">
          Upload PDFs, Schedules A–D, BOQs, and alignment drawings for parsing.
        </p>
      </div>

      <UploadZone
        projectId={projectId}
        onDocumentAdded={handleDocAdded}
        onDocumentUpdated={handleDocUpdated}
      />

      {loading ? (
        <div className="flex items-center justify-center py-12 text-muted">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-400 mr-2" />
          <span className="text-sm">Loading documents…</span>
        </div>
      ) : (
        <DocumentList
          documents={documents}
          onDelete={handleDocDelete}
          onUpdated={handleDocUpdated}
        />
      )}
    </div>
  );
}
