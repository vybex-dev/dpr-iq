import { promises as fs } from "node:fs";
import path from "node:path";
import type {
  GeneratedReport,
  Observation,
  ProjectDocument,
} from "@/lib/types";

export interface SharedReportSnapshot {
  token: string;
  projectId: string;
  createdAt: string;
  report: Omit<GeneratedReport, "generatedAt"> & { generatedAt: string };
  observations: Array<Omit<Observation, "createdAt"> & { createdAt: string }>;
  documents: Array<
    Omit<ProjectDocument, "uploadedAt" | "extractedAt"> & {
      uploadedAt: string;
      extractedAt?: string;
    }
  >;
}

const SHARE_FILE = path.join("/tmp", "dpr-iq-shared-reports.json");
const memoryShares = new Map<string, SharedReportSnapshot>();

async function readStore(): Promise<Record<string, SharedReportSnapshot>> {
  try {
    const raw = await fs.readFile(SHARE_FILE, "utf8");
    return JSON.parse(raw) as Record<string, SharedReportSnapshot>;
  } catch {
    return {};
  }
}

async function writeStore(data: Record<string, SharedReportSnapshot>) {
  try {
    await fs.writeFile(SHARE_FILE, JSON.stringify(data), "utf8");
  } catch {
    // Ignore if filesystem is read-only; memoryShares still serves current instance
  }
}

export async function saveSharedReportSnapshot(
  snapshot: SharedReportSnapshot
): Promise<void> {
  const key = `${snapshot.projectId}:${snapshot.token}`;
  memoryShares.set(key, snapshot);
  const store = await readStore();
  store[key] = snapshot;
  await writeStore(store);
}

export async function getSharedReportSnapshot(
  projectId: string,
  token: string
): Promise<SharedReportSnapshot | null> {
  const key = `${projectId}:${token}`;
  const inMem = memoryShares.get(key);
  if (inMem) return inMem;

  const store = await readStore();
  const found = store[key] ?? null;
  if (found) memoryShares.set(key, found);
  return found;
}
