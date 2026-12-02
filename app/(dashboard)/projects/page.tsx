"use client";

import { useEffect, useRef, useState } from "react";
import { DEMO_EMAIL } from "@/lib/firebase/auth";
import { motion } from "framer-motion";
import {
  FolderKanban,
  Plus,
  ArrowRight,
  Search,
  Loader2,
  Sparkles,
} from "lucide-react";
import { useAuthContext } from "@/components/providers/AuthProvider";
import { getUserProjects, deleteProject } from "@/lib/firebase/firestore";
import { seedNH753BDemoProject } from "@/lib/demo/seedNH753B";
import { useAppStore } from "@/store";
import { ProjectCard } from "@/components/projects/ProjectCard";
import { NewProjectModal } from "@/components/projects/NewProjectModal";
import { SkeletonCard } from "@/components/ui/Skeleton";

export default function ProjectsPage() {
  const { user } = useAuthContext();
  const { projects, setProjects, addProject, removeProject } = useAppStore();
  const [loading, setLoading] = useState(true);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [search, setSearch] = useState("");
  const autoSeeded = useRef(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    getUserProjects(user.uid)
      .then(async (list) => {
        if (!active) return;
        // Demo/judge account: make sure the sample project exists (once).
        if (
          list.length === 0 &&
          user.email === DEMO_EMAIL &&
          !autoSeeded.current
        ) {
          autoSeeded.current = true;
          try {
            list = [await seedNH753BDemoProject(user.uid)];
          } catch {
            /* fall through to the manual "Load demo" button */
          }
        }
        if (active) setProjects(list);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, setProjects]);

  const handleDelete = async (projectId: string) => {
    await deleteProject(projectId);
    removeProject(projectId);
  };

  const handleLoadDemo = async () => {
    if (!user) return;
    setSeedingDemo(true);
    try {
      const demoProj = await seedNH753BDemoProject(user.uid);
      addProject(demoProj);
    } finally {
      setSeedingDemo(false);
    }
  };

  const filtered = search.trim()
    ? projects.filter(
        (p) =>
          p.name.toLowerCase().includes(search.toLowerCase()) ||
          p.highwayCode.toLowerCase().includes(search.toLowerCase())
      )
    : projects;

  return (
    <div className="max-w-7xl mx-auto space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Projects</h1>
          <p className="text-sm text-muted mt-1">
            Manage your NHAI DPR review projects and highway corridors.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleLoadDemo}
            disabled={seedingDemo}
            className="flex items-center gap-2 h-9 px-3.5 rounded-xl border border-primary/25 bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/15 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {seedingDemo ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {seedingDemo ? "Loading NH-753B…" : "Load NH-753B Demo"}
          </button>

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

      {projects.length > 0 && (
        <div className="relative max-w-md">
          <Search className="h-4 w-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by project name or highway code (e.g. NH-753B)..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-border bg-surface text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : filtered.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="surface-card flex flex-col items-center justify-center py-20 rounded-2xl border border-dashed border-border text-center"
        >
          <div className="h-12 w-12 rounded-2xl bg-surface-2 border border-border flex items-center justify-center mb-4">
            <FolderKanban className="h-6 w-6 text-primary" />
          </div>
          <h3 className="font-display text-base font-semibold text-foreground mb-2">
            {search ? "No matching projects" : "No projects yet"}
          </h3>
          <p className="text-xs text-muted max-w-xs mb-6 leading-relaxed">
            {search
              ? "Try a different highway code or project title."
              : "Create a project to start uploading DPR documents and running AI validation."}
          </p>
          {!search && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="flex items-center gap-2 h-9 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-semibold shadow-subtle hover:bg-primary-hover transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Create your first project
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </motion.div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((project, index) => (
            <ProjectCard
              key={project.id}
              project={project}
              index={index}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      <NewProjectModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={(p) => addProject(p)}
      />
    </div>
  );
}
