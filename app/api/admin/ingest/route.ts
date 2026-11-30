/**
 * POST /api/admin/ingest
 *
 * Upgrade 1 — Real PDF Processing
 * Server-side API route. Uses Firestore REST + service-account JWT (bypasses
 * client-SDK auth rules). Calls AI extractors directly in-process.
 *
 * Body: { uid: string, projectId?: string, dryRun?: boolean }
 * Auth: Bearer <INGEST_SECRET> (required; no default). In production also needs ENABLE_ADMIN_INGEST=1.
 */

import { NextRequest, NextResponse } from "next/server";
import path from "path";
import { promises as fsp } from "fs";
import crypto from "crypto";

import { parsePdfBuffer } from "@/lib/pdf/parser";
import { extractDocumentIntelligence } from "@/lib/ai/extractors";
import { runValidationPipeline } from "@/lib/ai/validators";
import type { DocumentCategory, ExtractedDocumentData } from "@/lib/types";
import type { DraftObservation } from "@/lib/ai/validators/ircRules";

export const runtime = "nodejs";
export const maxDuration = 300;

// ── Paths ─────────────────────────────────────────────────────────────────────
const NHAI_ROOT = path.resolve(process.cwd(), "..");   // dpr-iq/../ = NHAI/
const SA_PATH = path.join(NHAI_ROOT, "dpr-iq-1f27b-firebase-adminsdk-fbsvc-b84d096b6c.json");
const FIRESTORE_PROJECT = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!;

// ── PDF Catalog ───────────────────────────────────────────────────────────────
const PDF_CATALOG: Array<{ fileName: string; category: DocumentCategory; absPath: string }> = [
  { fileName: "Schedule A (NH-753B).pdf", category: "schedule_a",
    absPath: path.join(NHAI_ROOT, "Technical Schedules (PDF Files)", "Schedule A (NH-753B).pdf") },
  { fileName: "Schedule B (NH-753B).pdf", category: "schedule_b",
    absPath: path.join(NHAI_ROOT, "Technical Schedules (PDF Files)", "Schedule B (NH-753B).pdf") },
  { fileName: "Schedule C (NH-753B).pdf", category: "schedule_c",
    absPath: path.join(NHAI_ROOT, "Technical Schedules (PDF Files)", "Schedule C (NH-753B).pdf") },
  { fileName: "Schedule D (NH-753B).pdf", category: "schedule_d",
    absPath: path.join(NHAI_ROOT, "Technical Schedules (PDF Files)", "Schedule D (NH-753B).pdf") },
  { fileName: "NH 753B Draft DPR (Main Report)-R1.pdf", category: "dpr",
    absPath: path.join(NHAI_ROOT, "Reports", "NH 753B Draft DPR (Main Report)-R1.pdf") },
  { fileName: "NH 753B - Pavement Design Report.pdf", category: "other",
    absPath: path.join(NHAI_ROOT, "Reports", "NH 753B - Pavement Design Report.pdf") },
  { fileName: "NH 753B Traffic Survey Report.pdf", category: "other",
    absPath: path.join(NHAI_ROOT, "Reports", "NH 753B Traffic Survey Report.pdf") },
];

// ── Wide chunking (fixes table row truncation) ────────────────────────────────
const WIDE_MAX = 2400;
const WIDE_OVERLAP = 200;

function wideChunk(text: string, pageNumber: number, startIdx: number) {
  const cleaned = text.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!cleaned) return [];
  if (cleaned.length <= WIDE_MAX) return [{ chunkIndex: startIdx, pageNumber, text: cleaned, charCount: cleaned.length }];
  const chunks: Array<{ chunkIndex: number; pageNumber: number; text: string; charCount: number }> = [];
  let cursor = 0, idx = startIdx;
  while (cursor < cleaned.length) {
    let end = Math.min(cursor + WIDE_MAX, cleaned.length);
    if (end < cleaned.length) {
      const nl = cleaned.lastIndexOf("\n", end);
      const sp = cleaned.lastIndexOf(" ", end);
      if (nl > cursor + WIDE_MAX * 0.6) end = nl;
      else if (sp > cursor + WIDE_MAX * 0.6) end = sp;
    }
    const slice = cleaned.slice(cursor, end).trim();
    if (slice) chunks.push({ chunkIndex: idx++, pageNumber, text: slice, charCount: slice.length });
    if (end >= cleaned.length) break;
    cursor = Math.max(end - WIDE_OVERLAP, cursor + 1);
  }
  return chunks;
}

// ── Firestore REST (service-account JWT) ──────────────────────────────────────
let _token = "";
let _tokenExp = 0;

async function getToken(sa: Record<string, string>) {
  const now = Math.floor(Date.now() / 1000);
  if (_token && now < _tokenExp - 30) return _token;

  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    iss: sa.client_email, sub: sa.client_email,
    aud: "https://oauth2.googleapis.com/token",
    iat: now, exp: now + 3600,
    scope: "https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/datastore",
  })).toString("base64url");

  const sigInput = `${header}.${payload}`;
  const key = crypto.createPrivateKey(sa.private_key);
  const sig = crypto.sign("sha256", Buffer.from(sigInput), key).toString("base64url");
  const jwt = `${sigInput}.${sig}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`,
  });
  if (!res.ok) throw new Error(`JWT exchange: ${res.status} ${await res.text()}`);
  const json = await res.json() as { access_token: string; expires_in: number };
  _token = json.access_token;
  _tokenExp = now + (json.expires_in ?? 3600);
  return _token;
}

function fsVal(v: unknown): unknown {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fsVal) } };
  if (typeof v === "object") {
    const f: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) f[k] = fsVal(val);
    return { mapValue: { fields: f } };
  }
  return { stringValue: String(v) };
}

function fsDoc(obj: Record<string, unknown>) {
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) fields[k] = fsVal(v);
  return { fields };
}

function fromVal(v: Record<string, unknown>): unknown {
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return parseInt(v.integerValue as string, 10);
  if ("doubleValue" in v) return v.doubleValue;
  if ("stringValue" in v) return v.stringValue;
  if ("timestampValue" in v) return new Date(v.timestampValue as string);
  if ("arrayValue" in v) return ((v.arrayValue as { values?: unknown[] }).values ?? []).map(x => fromVal(x as Record<string, unknown>));
  if ("mapValue" in v) {
    const out: Record<string, unknown> = {};
    for (const [k, fv] of Object.entries((v.mapValue as { fields?: Record<string, unknown> }).fields ?? {})) out[k] = fromVal(fv as Record<string, unknown>);
    return out;
  }
  return null;
}

function fromDoc(doc: { name?: string; fields?: Record<string, unknown> }) {
  const out: Record<string, unknown> = { _id: (doc.name ?? "").split("/").pop() ?? "" };
  for (const [k, v] of Object.entries(doc.fields ?? {})) out[k] = fromVal(v as Record<string, unknown>);
  return out;
}

class FS {
  base: string;
  batchBase: string;
  token: string;

  constructor(projectId: string, token: string) {
    this.base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
    this.batchBase = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:batchWrite`;
    this.token = token;
  }

  async req(method: string, url: string, body?: unknown) {
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`FS ${method} → ${res.status}: ${await res.text()}`);
    return res.status === 204 ? null : res.json();
  }

  async add(col: string, data: Record<string, unknown>) {
    const result = await this.req("POST", `${this.base}/${col}`, fsDoc({ ...data, createdAt: new Date(), updatedAt: new Date() })) as { name: string };
    return result.name.split("/").pop()!;
  }

  async set(col: string, id: string, data: Record<string, unknown>) {
    // Strip synthetic _id and undefined values before writing
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      if (k === "_id" || v === undefined) continue;
      clean[k] = v;
    }
    const doc = fsDoc(clean);
    const fields = Object.keys(doc.fields);
    // Each field needs its own updateMask.fieldPaths param
    const maskParams = fields.map(f => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join("&");
    await this.req("PATCH", `${this.base}/${col}/${id}?${maskParams}`, doc);
  }

  async get(col: string, id: string) {
    try { return fromDoc(await this.req("GET", `${this.base}/${col}/${id}`) as { name?: string; fields?: Record<string, unknown> }); }
    catch { return null; }
  }

  async query(col: string, filters: [string, string, unknown][]) {
    const where = filters.map(([f, op, val]) => ({
      fieldFilter: { field: { fieldPath: f }, op: op === "==" ? "EQUAL" : op, value: fsVal(val) },
    }));
    const body = {
      structuredQuery: {
        from: [{ collectionId: col }],
        where: where.length === 1 ? where[0] : { compositeFilter: { op: "AND", filters: where } },
      },
    };
    const result = await this.req("POST",
      `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT}/databases/(default)/documents:runQuery`, body) as Array<{ document?: { name?: string; fields?: Record<string, unknown> } }>;
    return (Array.isArray(result) ? result : []).filter(r => r.document).map(r => fromDoc(r.document!));
  }

  async batchWrite(writes: unknown[]) {
    if (!writes.length) return;
    await this.req("POST", this.batchBase, { writes });
  }
}

// ── Main handler ──────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  // This endpoint reads local files and a service-account key: it must be switched on explicitly
  // in production (ENABLE_ADMIN_INGEST=1) and is a developer tool otherwise.
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_ADMIN_INGEST !== "1") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const secret = process.env.INGEST_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: "INGEST_SECRET is not configured on the server" },
      { status: 503 }
    );
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const bearerToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7)
    : "";
  const expectedBuf = Buffer.from(secret, "utf8");
  const providedBuf = Buffer.from(bearerToken, "utf8");
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { uid?: string; projectId?: string; dryRun?: boolean; fsToken?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
  const { uid, projectId: existingProjectId, dryRun = false, fsToken: providedToken } = body;

  if (!uid && !dryRun) return NextResponse.json({ error: "uid required" }, { status: 400 });

  const log: string[] = [];
  const push = (m: string) => { log.push(m); console.log(`[ingest] ${m}`); };

  try {
    push("── NHAI Real PDF Ingest Pipeline ──");
    push(`Mode: ${dryRun ? "DRY RUN" : "LIVE"}  UID: ${uid ?? "n/a"}`);

    // ── Init Firestore REST ──
    let fs: FS | null = null;
    let sa: Record<string, string> | null = null;
    if (!dryRun) {
      push("Authenticating Firestore (service account JWT)…");
      sa = JSON.parse(await fsp.readFile(SA_PATH, "utf-8")) as Record<string, string>;
      // Use pre-provided token (passed from browser) or generate via service account
      const token = providedToken ?? await getToken(sa);
      fs = new FS(FIRESTORE_PROJECT, token);
      push("Auth ✔");
    }

    // ── Create project ──
    let projectId = existingProjectId ?? "";
    if (!dryRun && fs && uid) {
      push("Creating Firestore project record…");
      if (projectId) {
        const existing = await fs.get("projects", projectId);
        if (!existing) projectId = "";
        else push(`Reusing project ${projectId}`);
      }
      if (!projectId) {
        projectId = await fs.add("projects", {
          name: "Upgradation of NH-753B (GJ/MH Border–Sagbara–Netrang) [REAL DATA]",
          highwayCode: "NH-753B",
          description: "4-Laning of Design Ch. 116+670 to 172+900 (56.23 km) on HAM — ingested from real NHAI PDFs.",
          ownerId: uid,
          status: "processing",
          consistencyScore: 0,
          documentCount: 0,
          observationCount: 0,
        });
        push(`Project created: ${projectId}`);
      }
    }

    const allExtracted: ExtractedDocumentData[] = [];

    // ── Process each PDF ──
    for (const item of PDF_CATALOG) {
      push(`\n── ${item.category.toUpperCase()}: ${item.fileName}`);

      try { await fsp.stat(item.absPath); } catch {
        push(`⚠ Not found: ${item.absPath} — skipping`);
        continue;
      }

      push("Parsing PDF…");
      const fileBuffer = await fsp.readFile(item.absPath);
      const baseResult = await parsePdfBuffer(Buffer.from(fileBuffer));
      push(`Pages: ${baseResult.pageCount}  Base chunks: ${baseResult.chunks.length}`);

      // Re-chunk wider to keep full table rows
      const wide: Array<{ chunkIndex: number; pageNumber: number; text: string; charCount: number }> = [];
      let ci = 0;
      for (const c of baseResult.chunks) {
        const rc = wideChunk(c.text, c.pageNumber, ci);
        wide.push(...rc); ci += rc.length;
      }
      const finalChunks = wide.length > 0 ? wide : baseResult.chunks;
      push(`Wide chunks: ${finalChunks.length}  Chars: ${finalChunks.reduce((a, c) => a + c.charCount, 0).toLocaleString()}`);

      if (finalChunks.length === 0) {
        finalChunks.push({ chunkIndex: 0, pageNumber: 1, text: `[Scanned PDF] ${item.fileName}`, charCount: 50 });
      }

      push(`Preview: "${finalChunks[0]?.text?.slice(0, 180).replace(/\n/g, " ")}…"`);

      if (dryRun) { push("DRY RUN — skip"); continue; }
      if (!fs || !uid) continue;

      // Refresh token if needed (long extraction may expire it)
      if (sa) fs.token = await getToken(sa);

      // ── Save doc record ──
      push("Saving document record…");
      const stat = await fsp.stat(item.absPath);
      const docId = await fs.add("documents", {
        projectId, ownerId: uid,
        fileName: item.fileName,
        fileType: "application/pdf",
        fileURL: `local://${item.absPath}`,
        storagePath: item.absPath,
        fileSizeBytes: stat.size,
        category: item.category,
        status: "parsing",
        pageCount: baseResult.pageCount,
        chunkCount: finalChunks.length,
        uploadedAt: new Date(),
      });
      push(`Document ID: ${docId}`);

      // Update project documentCount (simple field-only update, no read-back needed)
      await fs.set("projects", projectId, { documentCount: ((await fs.get("projects", projectId) as Record<string, unknown>)?.documentCount as number || 0) + 1, updatedAt: new Date() });

      // ── Save chunks in batches ──
      push(`Saving ${finalChunks.length} chunks…`);
      const docBase = `projects/${FIRESTORE_PROJECT}/databases/(default)/documents`;
      for (let i = 0; i < finalChunks.length; i += 400) {
        const slice = finalChunks.slice(i, i + 400);
        const writes = slice.map(chunk => ({
          update: {
            name: `${docBase}/document_chunks/${crypto.randomUUID()}`,
            fields: fsDoc({
              documentId: docId, projectId, ownerId: uid,
              chunkIndex: chunk.chunkIndex,
              pageNumber: chunk.pageNumber,
              text: chunk.text,
              charCount: chunk.charCount,
              createdAt: new Date(),
            }).fields,
          },
        }));
        await fs.batchWrite(writes);
        push(`  chunks ${i + 1}–${Math.min(i + 400, finalChunks.length)} saved`);
      }

      // ── AI Extraction ──
      push("Running AI extraction (Gemini → Groq Qwen fallback)…");
      let extracted;
      try {
        extracted = await extractDocumentIntelligence(finalChunks, { fileName: item.fileName, category: item.category });
        push(`Provider: ${extracted.provider}  Tables: ${extracted.tables.length}  Chainages: ${extracted.chainages.length}  Structures: ${extracted.structures.length}  Params: ${extracted.designParams.length}`);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        push(`✗ AI extraction failed: ${errMsg}`);
        await fs.set("documents", docId, { status: "error", errorMessage: errMsg });
        continue;
      }

      // ── Save ExtractedDocumentData ──
      push("Saving ExtractedDocumentData…");
      if (sa) fs.token = await getToken(sa);
      await fs.set("extracted_data", docId, {
        documentId: docId, projectId, ownerId: uid,
        fileName: item.fileName, category: item.category,
        summary: extracted.summary,
        tables: extracted.tables,
        chainages: extracted.chainages,
        structures: extracted.structures,
        quantities: extracted.quantities,
        designParams: extracted.designParams,
        missingSections: extracted.missingSections,
        provider: extracted.provider,
        extractedAt: new Date(),
      });
      await fs.set("documents", docId, { status: "extracted", extractedAt: new Date() });
      push("Stored ✔");

      allExtracted.push({
        id: docId, documentId: docId, projectId, ownerId: uid!,
        extractedAt: new Date(), ...extracted,
        fileName: item.fileName, category: item.category,
      });
    }

    if (dryRun || allExtracted.length === 0) {
      push(dryRun ? "\n✅ Dry run complete." : "\n⚠ No docs extracted.");
      return NextResponse.json({ success: true, dryRun, log });
    }

    // ── Validation ──
    push(`\n── Validation on ${allExtracted.length} real docs…`);
    const valResult = await runValidationPipeline(allExtracted);
    push(`Observations: ${valResult.observations.length}  Score: ${valResult.consistencyScore}`);

    // Save observations
    push("Saving observations…");
    if (fs && uid) {
      if (sa) fs.token = await getToken(sa);

      // Delete existing observations
      const existing = await fs.query("observations", [["projectId", "==", projectId], ["ownerId", "==", uid]]) as Array<Record<string, unknown>>;
      if (existing.length > 0) {
        const docBase = `projects/${FIRESTORE_PROJECT}/databases/(default)/documents`;
        const delWrites = existing.map(d => ({ delete: `${docBase}/observations/${d._id}` }));
        for (let i = 0; i < delWrites.length; i += 400) await fs.batchWrite(delWrites.slice(i, i + 400));
        push(`Cleared ${existing.length} old observations`);
      }

      // Write new observations
      const docBase = `projects/${FIRESTORE_PROJECT}/databases/(default)/documents`;
      const obs = valResult.observations as DraftObservation[];
      for (let i = 0; i < obs.length; i += 400) {
        const writes = obs.slice(i, i + 400).map(o => ({
          update: {
            name: `${docBase}/observations/${crypto.randomUUID()}`,
            fields: fsDoc({ ...o, projectId, ownerId: uid, status: "open", createdAt: new Date() }).fields,
          },
        }));
        await fs.batchWrite(writes);
      }

      // Update project final state
      await fs.set("projects", projectId, {
        status: "done",
        consistencyScore: valResult.consistencyScore,
        observationCount: valResult.observations.length,
        updatedAt: new Date(),
      });
      push(`${obs.length} observations saved ✔`);
    }

    push("\n╔══════════════════════════════════════╗");
    push("║     INGESTION COMPLETE ✅             ║");
    push("╚══════════════════════════════════════╝");
    push(`Project ID: ${projectId}`);
    push(`Documents: ${allExtracted.length}`);
    push(`Observations: ${valResult.observations.length}`);
    push(`Score: ${valResult.consistencyScore}`);

    return NextResponse.json({
      success: true, projectId,
      documentsIngested: allExtracted.length,
      observationCount: valResult.observations.length,
      consistencyScore: valResult.consistencyScore,
      severityCounts: valResult.severityCounts,
      log,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Ingest failed";
    console.error("[ingest] FATAL:", msg);
    return NextResponse.json({ success: false, error: msg, log }, { status: 500 });
  }
}
