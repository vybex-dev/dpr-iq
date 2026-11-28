"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, FolderPlus, Loader2, Compass } from "lucide-react";
import { createProject } from "@/lib/firebase/firestore";
import { useAuthContext } from "@/components/providers/AuthProvider";
import {
  APPLE_SHEET_SPRING,
  TactileButton,
} from "@/components/ui/MotionPrimitives";
import type { Project } from "@/lib/types";

interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (project: Project) => void;
}

export function NewProjectModal({
  open,
  onClose,
  onCreated,
}: NewProjectModalProps) {
  const { user } = useAuthContext();
  const [name, setName] = useState("");
  const [highwayCode, setHighwayCode] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setError("You must be signed in to create a project.");
      return;
    }
    if (!name.trim() || !highwayCode.trim()) {
      setError("Project name and highway code are required.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const project = await createProject(user.uid, {
        name,
        highwayCode,
        description,
      });
      setName("");
      setHighwayCode("");
      setDescription("");
      onCreated(project);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create project."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create DPR project"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/45 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={APPLE_SHEET_SPRING}
            className="relative w-full max-w-lg rounded-2xl border border-border bg-surface p-6 shadow-card-hover"
          >
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-foreground text-background flex items-center justify-center">
                  <FolderPlus className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-foreground">
                    Create DPR Project
                  </h2>
                  <p className="text-xs text-muted">
                    Set up a highway corridor workspace for technical review
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-muted hover:text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">
                  Project Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Four-Laning of Netrang–Sagbara Section"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-surface-2/50 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">
                  Highway Code <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={highwayCode}
                  onChange={(e) => setHighwayCode(e.target.value)}
                  placeholder="e.g., NH-753B"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-surface-2/50 text-sm font-mono text-foreground uppercase placeholder:normal-case placeholder:font-sans placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">
                  Description / Scope
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Chainage Km 0+000 to Km 48+500, EPC Mode, Gujarat…"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-surface-2/50 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all resize-none"
                />
              </div>

              {error && (
                <div className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs font-medium text-red-600 dark:text-red-400">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-border/70">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                  <Compass className="h-3.5 w-3.5 text-primary" />
                  PDF, Schedule A–D, BOQ, KMZ
                </span>

                <div className="flex items-center gap-2">
                  <TactileButton
                    type="button"
                    variant="secondary"
                    onClick={onClose}
                    disabled={submitting}
                  >
                    Cancel
                  </TactileButton>
                  <TactileButton type="submit" disabled={submitting}>
                    {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {submitting ? "Creating…" : "Create Project"}
                  </TactileButton>
                </div>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
