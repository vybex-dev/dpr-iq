"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Loader2, FolderKanban } from "lucide-react";
import { useAuthContext } from "@/components/providers/AuthProvider";
import {
  getUserProjects,
  getUserDocuments,
  deleteDocumentRecord,
} from "@/lib/firebase/firestore";
import { deleteStorageFile } from "@/lib/firebase/storage";
import { useAppStore } from "@/store";
import { UploadZone } from "@/components/documents/UploadZone";
import { DocumentList } from "@/components/documents/DocumentList";
import { NewProjectModal } from "@/components/projects/NewProjectModal";
import type { ProjectDocument } from "@/lib/types";

export default function DocumentsPage() {
  const { user } = useAuthContext();
  const { projects, setProjects, addProject } = useAppStore();
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    Promise.all([getUserProjects(user.uid), getUserDocuments(user.uid)])
      .then(([projList, docList]) => {
        if (!active) return;
        setProjects(projList);
        setDocuments(docList);
        if (projList.length > 0 && selectedProjectId === "all") {
          setSelectedProjectId(projList[0].id);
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
  }, [user]);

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

  const visibleDocs =
    selectedProjectId === "all"
      ? documents
      : documents.filter((d) => d.projectId === selectedProjectId);

  const uploadTargetProjectId =
    selectedProjectId !== "all"
      ? selectedProjectId
      : projects[0]?.id ?? null;

  return (
    <div className="max-w-7xl mx-auto space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Documents</h1>
          <p className="text-sm text-muted mt-1">
            Upload, parse, and inspect DPR documents across your projects.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {projects.length > 0 && (
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="h-9 px-3.5 rounded-xl border border-border bg-surface text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              <option value="all">All Projects ({documents.length})</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.highwayCode} — {p.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-2 h-9 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-semibold shadow-subtle hover:bg-primary-hover transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Project
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-muted">
          <Loader2 className="h-5 w-5 animate-spin text-primary mr-2" />
          <span className="text-xs font-medium">Loading documents…</span>
        </div>
      ) : !uploadTargetProjectId ? (
        <div className="surface-card flex flex-col items-center justify-center py-20 rounded-2xl border border-dashed border-border text-center">
          <div className="h-12 w-12 rounded-2xl bg-surface-2 border border-border flex items-center justify-center mb-4">
            <FolderKanban className="h-6 w-6 text-primary" />
          </div>
          <h3 className="font-display text-base font-semibold text-foreground mb-2">
            Create a project first
          </h3>
          <p className="text-xs text-muted max-w-xs mb-6 leading-relaxed">
            Documents are organized inside highway projects. Create your first
            project to start uploading DPR PDFs.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-2 h-9 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-semibold shadow-subtle hover:bg-primary-hover transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Create Project
          </button>
        </div>
      ) : (
        <>
          <UploadZone
            projectId={uploadTargetProjectId}
            onDocumentAdded={handleDocAdded}
            onDocumentUpdated={handleDocUpdated}
          />
          <DocumentList
            documents={visibleDocs}
            onDelete={handleDocDelete}
            onUpdated={handleDocUpdated}
          />
        </>
      )}

      <NewProjectModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={(p) => {
          addProject(p);
          setSelectedProjectId(p.id);
        }}
      />
    </div>
  );
}
