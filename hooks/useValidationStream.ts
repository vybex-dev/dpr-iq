"use client";

import { useState, useCallback } from "react";
import {
  getDocumentChunks,
  getExtractedDataByProject,
  saveValidationResults,
  type NewObservationInput,
} from "@/lib/firebase/firestore";
import { authFetch } from "@/lib/firebase/authFetch";
import type { ParsedAlignmentData } from "@/lib/map/kmzParser";
import type { Observation, Severity } from "@/lib/types";

interface StreamState {
  isRunning: boolean;
  progress: number;
  stageMessage: string;
  liveObservations: NewObservationInput[];
  savedObservations: Observation[];
  consistencyScore: number | null;
  severityCounts: Record<Severity, number> | null;
  error: string | null;
}

export function useValidationStream() {
  const [state, setState] = useState<StreamState>({
    isRunning: false,
    progress: 0,
    stageMessage: "",
    liveObservations: [],
    savedObservations: [],
    consistencyScore: null,
    severityCounts: null,
    error: null,
  });

  const startValidation = useCallback(
    async (projectId: string, ownerId: string) => {
      setState({
        isRunning: true,
        progress: 5,
        stageMessage: "Loading extracted project intelligence…",
        liveObservations: [],
        savedObservations: [],
        consistencyScore: null,
        severityCounts: null,
        error: null,
      });

      try {
        const extractedDocs = await getExtractedDataByProject(
          projectId,
          ownerId
        );

        if (extractedDocs.length === 0) {
          throw new Error(
            "No AI-extracted documents found in this project. Upload documents and run 'Extract AI' first."
          );
        }

        // Load raw page texts from document_chunks for strict "no quote, no finding" verification
        const pageTextsByDoc: Record<string, Record<number, string>> = {};
        await Promise.all(
          extractedDocs.map(async (ed) => {
            try {
              const chunks = await getDocumentChunks(ed.documentId, ownerId);
              const byPage: Record<number, string> = {};
              for (const ch of chunks) {
                byPage[ch.pageNumber] = byPage[ch.pageNumber]
                  ? `${byPage[ch.pageNumber]}\n${ch.text}`
                  : ch.text;
              }
              // Only pages that extracted records point at can be cited: keeps the request small.
              const wanted = new Set<number>();
              for (const r of [
                ...ed.designParams,
                ...ed.structures,
                ...ed.chainages,
                ...ed.quantities,
                ...ed.tables,
              ]) {
                if (typeof r.pageNumber === "number") wanted.add(r.pageNumber);
              }
              const trimmed: Record<number, string> = {};
              for (const p of wanted) if (byPage[p]) trimmed[p] = byPage[p];
              if (Object.keys(byPage).length > 0) {
                pageTextsByDoc[ed.fileName] = trimmed;
              }
            } catch {
              // ignore chunk fetch failures for individual docs
            }
          })
        );

        // Fetch alignment KMZ data for horizontal curve radius/length validation
        let alignmentData: ParsedAlignmentData | null = null;
        try {
          const alignRes = await authFetch("/api/map/alignment");
          if (alignRes.ok) {
            alignmentData = (await alignRes.json()) as ParsedAlignmentData;
          }
        } catch {
          // optional alignment check
        }

        const res = await authFetch("/api/validation/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            extractedDocs,
            pageTextsByDoc,
            alignmentData,
          }),
        });

        if (!res.ok || !res.body) {
          throw new Error(`Validation stream failed (HTTP ${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        let finalObservations: NewObservationInput[] = [];
        let finalScore = 100;
        let finalCounts: Record<Severity, number> = {
          critical: 0,
          major: 0,
          minor: 0,
          advisory: 0,
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const parts = buffer.split("\n\n");
          buffer = parts.pop() ?? "";

          for (const part of parts) {
            const lines = part.split("\n");
            let eventName = "message";
            let dataStr = "";

            for (const line of lines) {
              if (line.startsWith("event:")) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith("data:")) {
                dataStr += line.slice(5).trim();
              }
            }

            if (!dataStr) continue;
            const parsed = JSON.parse(dataStr);

            if (eventName === "status") {
              setState((prev) => ({
                ...prev,
                progress: parsed.progress ?? prev.progress,
                stageMessage: parsed.message ?? prev.stageMessage,
              }));
            } else if (eventName === "observation") {
              setState((prev) => ({
                ...prev,
                liveObservations: [
                  ...prev.liveObservations,
                  parsed.observation,
                ],
              }));
            } else if (eventName === "complete") {
              finalObservations = parsed.observations ?? [];
              finalScore = parsed.consistencyScore ?? 100;
              finalCounts = parsed.severityCounts ?? finalCounts;
            } else if (eventName === "error") {
              throw new Error(parsed.error || "Validation error");
            }
          }
        }

        setState((prev) => ({
          ...prev,
          progress: 98,
          stageMessage: "Saving evidence-linked observations to Firestore…",
        }));

        const saved = await saveValidationResults(
          projectId,
          ownerId,
          finalObservations,
          finalScore
        );

        setState({
          isRunning: false,
          progress: 100,
          stageMessage: `Validation complete — ${saved.length} observations saved.`,
          liveObservations: finalObservations,
          savedObservations: saved,
          consistencyScore: finalScore,
          severityCounts: finalCounts,
          error: null,
        });

        return { saved, consistencyScore: finalScore };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Validation failed";
        setState((prev) => ({
          ...prev,
          isRunning: false,
          error: message,
        }));
        throw err;
      }
    },
    []
  );

  return { ...state, startValidation };
}
