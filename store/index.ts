import { create } from "zustand";
import type { Project, ProjectDocument } from "@/lib/types";

interface AppStore {
  projects: Project[];
  activeProjectId: string | null;
  documents: ProjectDocument[];
  setProjects: (projects: Project[]) => void;
  addProject: (project: Project) => void;
  removeProject: (projectId: string) => void;
  setActiveProjectId: (id: string | null) => void;
  setDocuments: (docs: ProjectDocument[]) => void;
  upsertDocument: (doc: ProjectDocument) => void;
  removeDocument: (docId: string) => void;
}

export const useAppStore = create<AppStore>((set) => ({
  projects: [],
  activeProjectId: null,
  documents: [],
  setProjects: (projects) => set({ projects }),
  addProject: (project) =>
    set((state) => ({ projects: [project, ...state.projects] })),
  removeProject: (projectId) =>
    set((state) => ({
      projects: state.projects.filter((p) => p.id !== projectId),
      activeProjectId:
        state.activeProjectId === projectId ? null : state.activeProjectId,
    })),
  setActiveProjectId: (activeProjectId) => set({ activeProjectId }),
  setDocuments: (documents) => set({ documents }),
  upsertDocument: (doc) =>
    set((state) => {
      const exists = state.documents.some((d) => d.id === doc.id);
      if (exists) {
        return {
          documents: state.documents.map((d) => (d.id === doc.id ? doc : d)),
        };
      }
      return { documents: [doc, ...state.documents] };
    }),
  removeDocument: (docId) =>
    set((state) => ({
      documents: state.documents.filter((d) => d.id !== docId),
    })),
}));
