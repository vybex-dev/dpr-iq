#!/usr/bin/env node
/**
 * Upgrade 1 — Real PDF Processing (No firebase-admin required)
 * ─────────────────────────────────────────────────────────────────────────────
 * Reads every NHAI PDF, chunks with pdf-parse, calls the running Next.js dev
 * server's existing API routes (parse → extract → validate), then writes
 * results to Firestore via the REST API using a service-account JWT.
 *
 * Usage (with the Next.js dev server already running on :3000):
 *   node scripts/ingest-real-pdfs.mjs --uid <firebaseUID>
 *   node scripts/ingest-real-pdfs.mjs --uid <uid> --dry-run   # parse only
 *   node scripts/ingest-real-pdfs.mjs --uid <uid> --project-id <id>  # reuse project
 *
 * The UID is your Firebase Auth UID (find in Firebase Console → Authentication).
 */

import { readFile as fsReadFile, stat as fsStat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import crypto from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");       // dpr-iq/
const NHAI_ROOT = path.resolve(ROOT, "..");       // Desktop/NHAI/

// ── Load .env.local ───────────────────────────────────────────────────────────
async function loadEnv() {
  try {
    const text = await fsReadFile(path.join(ROOT, ".env.local"), "utf-8");
    for (const line of text.split("\n")) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const eq = t.indexOf("=");
      if (eq < 1) continue;
      const k = t.slice(0, eq).trim();
      const v = t.slice(eq + 1).trim().replace(/\s*#.*$/, "").trim();
      if (k && !process.env[k]) process.env[k] = v;
    }
  } catch { /* ignore */ }
}

// ── CLI ───────────────────────────────────────────────────────────────────────
function parseArgs() {
  const args = process.argv.slice(2);
  let uid = process.env.INGEST_UID || "";
  let existingProjectId = "";
  let dryRun = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--uid" && args[i + 1]) uid = args[++i];
    if (args[i] === "--project-id" && args[i + 1]) existingProjectId = args[++i];
    if (args[i] === "--dry-run") dryRun = true;
  }
  return { uid, existingProjectId, dryRun };
}

// ── PDF catalog ───────────────────────────────────────────────────────────────
const PDF_CATALOG = [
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

// ── PDF chunking (mirrors lib/pdf/parser.ts with wider chunk window) ──────────
const MAX_CHUNK_CHARS = 2400;
const CHUNK_OVERLAP = 200;

function splitPageIntoChunks(pageNumber, rawText, startIndex) {
  const cleaned = rawText.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!cleaned) return [];
  if (cleaned.length <= MAX_CHUNK_CHARS) {
    return [{ chunkIndex: startIndex, pageNumber, text: cleaned, charCount: cleaned.length }];
  }
  const chunks = [];
  let cursor = 0, idx = startIndex;
  while (cursor < cleaned.length) {
    let end = Math.min(cursor + MAX_CHUNK_CHARS, cleaned.length);
    if (end < cleaned.length) {
      const nl = cleaned.lastIndexOf("\n", end);
      const sp = cleaned.lastIndexOf(" ", end);
      if (nl > cursor + MAX_CHUNK_CHARS * 0.6) end = nl;
      else if (sp > cursor + MAX_CHUNK_CHARS * 0.6) end = sp;
    }
    const slice = cleaned.slice(cursor, end).trim();
    if (slice) chunks.push({ chunkIndex: idx++, pageNumber, text: slice, charCount: slice.length });
    if (end >= cleaned.length) break;
    cursor = Math.max(end - CHUNK_OVERLAP, cursor + 1);
  }
  return chunks;
}

async function parsePdf(buffer) {
  const req = createRequire(import.meta.url);
  const pdfParse = req(path.join(ROOT, "node_modules", "pdf-parse", "lib", "pdf-parse.js"));
  const pages = [];
  const data = await pdfParse(buffer, {
    pagerender: async (pageData) => {
      const tc = await pageData.getTextContent();
      let lastY, pageText = "";
      for (const item of tc.items) {
        const cy = item.transform ? item.transform[5] : undefined;
        if (lastY !== undefined && cy !== undefined && Math.abs(lastY - cy) > 2) pageText += "\n";
        else if (pageText && !pageText.endsWith(" ") && !pageText.endsWith("\n")) pageText += " ";
        pageText += item.str;
        lastY = cy;
      }
      pages.push(pageText);
      return pageText;
    },
  });
  const chunks = [];
  let ci = 0;
  if (pages.length > 0) {
    pages.forEach((pt, i) => { const pc = splitPageIntoChunks(i + 1, pt, ci); chunks.push(...pc); ci += pc.length; });
  } else if (data.text?.trim()) {
    chunks.push(...splitPageIntoChunks(1, data.text, 0));
  }
  return { pageCount: data.numpages || pages.length || 1, chunks };
}

// ── Service-account JWT for Firestore REST ────────────────────────────────────
let _cachedToken = null;
let _tokenExpiry = 0;

async function getAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  if (_cachedToken && now < _tokenExpiry - 30) return _cachedToken;

  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    iss: serviceAccount.client_email,
    sub: serviceAccount.client_email,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
    scope: "https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/datastore",
  })).toString("base64url");

  const sigInput = `${header}.${payload}`;
  const privateKey = crypto.createPrivateKey(serviceAccount.private_key);
  const sig = crypto.sign("sha256", Buffer.from(sigInput), privateKey).toString("base64url");
  const jwt = `${sigInput}.${sig}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`,
  });
  if (!res.ok) throw new Error(`JWT exchange failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  _cachedToken = json.access_token;
  _tokenExpiry = now + (json.expires_in || 3600);
  return _cachedToken;
}

// ── Firestore REST helpers ────────────────────────────────────────────────────
function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  if (typeof val === "string") return { stringValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(toFirestoreValue) } };
  if (typeof val === "object") {
    const fields = {};
    for (const [k, v] of Object.entries(val)) fields[k] = toFirestoreValue(v);
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function toFirestoreDoc(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  return { fields };
}

function fromFirestoreValue(v) {
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return parseInt(v.integerValue, 10);
  if ("doubleValue" in v) return v.doubleValue;
  if ("stringValue" in v) return v.stringValue;
  if ("timestampValue" in v) return new Date(v.timestampValue);
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromFirestoreValue);
  if ("mapValue" in v) {
    const out = {};
    for (const [k, fv] of Object.entries(v.mapValue.fields || {})) out[k] = fromFirestoreValue(fv);
    return out;
  }
  return null;
}

function fromFirestoreDoc(doc) {
  const out = { _id: doc.name?.split("/").pop() || "" };
  for (const [k, v] of Object.entries(doc.fields || {})) out[k] = fromFirestoreValue(v);
  return out;
}

class FirestoreREST {
  constructor(projectId, token) {
    this.base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
    this.token = token;
    this.projectId = projectId;
  }

  async refreshToken(serviceAccount) {
    this.token = await getAccessToken(serviceAccount);
  }

  async _req(method, url, body) {
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Firestore ${method} ${url} → ${res.status}: ${txt}`);
    }
    return res.status === 204 ? null : res.json();
  }

  async addDoc(collection, data) {
    const doc = toFirestoreDoc({ ...data, createdAt: new Date(), updatedAt: new Date() });
    const result = await this._req("POST", `${this.base}/${collection}`, doc);
    return result.name.split("/").pop();
  }

  async setDoc(collection, docId, data) {
    const doc = toFirestoreDoc(data);
    const fields = Object.keys(doc.fields).join(",");
    await this._req("PATCH", `${this.base}/${collection}/${docId}?updateMask.fieldPaths=${fields}`, doc);
    return docId;
  }

  async updateDoc(collection, docId, data) {
    return this.setDoc(collection, docId, data);
  }

  async getDoc(collection, docId) {
    try {
      const doc = await this._req("GET", `${this.base}/${collection}/${docId}`);
      return fromFirestoreDoc(doc);
    } catch { return null; }
  }

  async queryDocs(collection, filters) {
    // Simple structured query
    const where = filters.map(([field, op, value]) => ({
      fieldFilter: {
        field: { fieldPath: field },
        op: op === "==" ? "EQUAL" : op,
        value: toFirestoreValue(value),
      },
    }));
    const body = {
      structuredQuery: {
        from: [{ collectionId: collection }],
        where: where.length === 1 ? where[0] : { compositeFilter: { op: "AND", filters: where } },
      },
    };
    const result = await this._req("POST", `${this.base.replace("/documents", "")}:runQuery`, body);
    return (Array.isArray(result) ? result : [])
      .filter(r => r.document)
      .map(r => fromFirestoreDoc(r.document));
  }

  async batchWrite(writes) {
    // writes: [{update: {name, fields}}, {delete: name}]
    if (writes.length === 0) return;
    const body = { writes };
    await this._req("POST",
      `https://firestore.googleapis.com/v1/projects/${this.projectId}/databases/(default)/documents:batchWrite`,
      body);
  }
}

// ── Firestore operations ──────────────────────────────────────────────────────
async function getOrCreateProject(fs, uid, existingProjectId, projectId) {
  if (existingProjectId) {
    const p = await fs.getDoc("projects", existingProjectId);
    if (p) { console.log(`  ↳ Using existing project: ${existingProjectId}`); return p; }
  }
  const id = await fs.addDoc("projects", {
    name: "Upgradation of NH-753B (GJ/MH Border–Sagbara–Netrang) [REAL DATA]",
    highwayCode: "NH-753B",
    description: "4-Laning of Design Ch. 116+670 to 172+900 (56.23 km) on HAM — ingested from real NHAI PDFs.",
    ownerId: uid,
    status: "processing",
    consistencyScore: 0,
    documentCount: 0,
    observationCount: 0,
  });
  console.log(`  ↳ Created new project: ${id}`);
  return { _id: id, ownerId: uid, documentCount: 0 };
}

function makeDocPath(projectId, docId) {
  return `projects/${projectId}/databases/(default)/documents`;
}

async function saveDocumentAndChunks(fs, uid, project, item, parseResult) {
  const stat = await fsStat(item.absPath);
  const docId = await fs.addDoc("documents", {
    projectId: project._id,
    ownerId: uid,
    fileName: item.fileName,
    fileType: "application/pdf",
    fileURL: `local://${item.absPath}`,
    storagePath: item.absPath,
    fileSizeBytes: stat.size,
    category: item.category,
    status: "parsing",
    pageCount: parseResult.pageCount,
    chunkCount: parseResult.chunks.length,
    uploadedAt: new Date(),
  });

  // Update project documentCount via setDoc (increment not available in REST easily — read-modify-write)
  const proj = await fs.getDoc("projects", project._id);
  await fs.setDoc("projects", project._id, {
    ...proj,
    documentCount: (proj?.documentCount || 0) + 1,
    updatedAt: new Date(),
  });

  // Save chunks in batches of 400 using batchWrite
  const base = `projects/${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}/databases/(default)/documents`;
  const chunks = parseResult.chunks;
  for (let i = 0; i < chunks.length; i += 400) {
    const slice = chunks.slice(i, i + 400);
    // Write chunks one by one (REST batchWrite for new docs needs auto-IDs)
    // Use individual writes for simplicity (up to 400 per pass)
    const writes = slice.map(chunk => ({
      update: {
        name: `${base}/document_chunks/${crypto.randomUUID()}`,
        fields: toFirestoreDoc({
          documentId: docId,
          projectId: project._id,
          ownerId: uid,
          chunkIndex: chunk.chunkIndex,
          pageNumber: chunk.pageNumber,
          text: chunk.text,
          charCount: chunk.charCount,
          createdAt: new Date(),
        }).fields,
      },
    }));
    await fs.batchWrite(writes);
    process.stdout.write(`\r  → Chunks saved: ${Math.min(i + 400, chunks.length)} / ${chunks.length}   `);
  }
  process.stdout.write("\n");

  return docId;
}

async function saveExtractedData(fs, uid, project, documentId, item, extracted) {
  await fs.setDoc("extracted_data", documentId, {
    documentId,
    projectId: project._id,
    ownerId: uid,
    fileName: item.fileName,
    category: item.category,
    summary: extracted.summary || "",
    tables: extracted.tables || [],
    chainages: extracted.chainages || [],
    structures: extracted.structures || [],
    quantities: extracted.quantities || [],
    designParams: extracted.designParams || [],
    missingSections: extracted.missingSections || [],
    provider: extracted.provider || "gemini",
    extractedAt: new Date(),
  });
  await fs.setDoc("documents", documentId, {
    status: "extracted",
    extractedAt: new Date(),
  });
}

async function saveValidationResults(fs, uid, project, observations, consistencyScore) {
  // Delete existing observations
  const existing = await fs.queryDocs("observations", [
    ["projectId", "==", project._id],
    ["ownerId", "==", uid],
  ]);
  if (existing.length > 0) {
    const base = `projects/${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}/databases/(default)/documents`;
    const delWrites = existing.map(d => ({ delete: `${base}/observations/${d._id}` }));
    for (let i = 0; i < delWrites.length; i += 400) {
      await fs.batchWrite(delWrites.slice(i, i + 400));
    }
  }

  // Write new observations
  const base = `projects/${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}/databases/(default)/documents`;
  for (let i = 0; i < observations.length; i += 400) {
    const writes = observations.slice(i, i + 400).map(obs => ({
      update: {
        name: `${base}/observations/${crypto.randomUUID()}`,
        fields: toFirestoreDoc({
          ...obs,
          projectId: project._id,
          ownerId: uid,
          status: "open",
          createdAt: new Date(),
        }).fields,
      },
    }));
    await fs.batchWrite(writes);
  }

  // Update project
  const proj = await fs.getDoc("projects", project._id);
  await fs.setDoc("projects", project._id, {
    ...proj,
    status: "done",
    consistencyScore,
    observationCount: observations.length,
    updatedAt: new Date(),
  });
}

// ── Next.js API calls ─────────────────────────────────────────────────────────
async function callExtractAPI(chunks, fileName, category, appUrl) {
  const res = await fetch(`${appUrl}/api/documents/extract`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName, category, chunks }),
  });
  if (!res.ok) throw new Error(`Extract API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (!json.success) throw new Error(json.error || "Extract failed");
  return json.extracted;
}

async function callValidationAPI(extractedDocs, appUrl) {
  const res = await fetch(`${appUrl}/api/validation/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ extractedDocs }),
  });
  if (!res.ok) throw new Error(`Validation API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (!json.success) throw new Error(json.error || "Validation failed");
  return json;
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  await loadEnv();
  const { uid, existingProjectId, dryRun } = parseArgs();
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  if (!uid && !dryRun) {
    console.error("❌  --uid <firebaseUID> is required (or set INGEST_UID env var)");
    console.error("    Find your UID: Firebase Console → Authentication → Users");
    process.exit(1);
  }

  console.log("╔════════════════════════════════════════════════════════╗");
  console.log("║   NHAI DPR-IQ  —  Real PDF Ingestion Pipeline         ║");
  console.log("╚════════════════════════════════════════════════════════╝");
  console.log(`Mode    : ${dryRun ? "DRY RUN (no Firestore writes)" : "LIVE"}`);
  console.log(`UID     : ${uid || "(dry-run, skipped)"}`);
  console.log(`App URL : ${appUrl}`);
  console.log(`Project : ${projectId}`);
  console.log(`PDFs    : ${PDF_CATALOG.length} files\n`);

  // ── Init Firestore REST client ──
  let fs;
  if (!dryRun) {
    console.log("▶ Authenticating with Firestore REST API…");
    const saPath = path.join(NHAI_ROOT, "dpr-iq-1f27b-firebase-adminsdk-fbsvc-b84d096b6c.json");
    const serviceAccount = JSON.parse(await fsReadFile(saPath, "utf-8"));
    const token = await getAccessToken(serviceAccount);
    fs = new FirestoreREST(projectId, token);
    // Store serviceAccount for token refresh
    fs._sa = serviceAccount;
    console.log("  ✔ Authenticated\n");
  }

  // ── Create project ──
  let project;
  if (!dryRun) {
    console.log("▶ Setting up Firestore project record…");
    project = await getOrCreateProject(fs, uid, existingProjectId, projectId);
    console.log(`  ✔ Project ID: ${project._id}\n`);
  }

  const allExtracted = [];

  // ── Process each PDF ──
  for (const item of PDF_CATALOG) {
    console.log(`▶ [${item.category.toUpperCase()}] ${item.fileName}`);

    try { await fsStat(item.absPath); } catch {
      console.warn(`  ⚠ File not found: ${item.absPath} — skipping\n`);
      continue;
    }

    // Parse
    console.log("  → Parsing PDF chunks…");
    const buffer = await fsReadFile(item.absPath);
    const parseResult = await parsePdf(buffer);
    console.log(`  ✔ Pages: ${parseResult.pageCount}  Chunks: ${parseResult.chunks.length}`);

    if (parseResult.chunks.length === 0) {
      parseResult.chunks.push({ chunkIndex: 0, pageNumber: 1,
        text: `[Scanned/No-text PDF] ${item.fileName}`, charCount: 50 });
    }

    const preview = parseResult.chunks[0]?.text?.slice(0, 180).replace(/\n/g, " ") || "";
    console.log(`  Preview: "${preview}…"`);

    if (dryRun) { console.log("  [dry-run] Skipping AI + Firestore\n"); continue; }

    // Refresh token before Firestore writes (long extraction may expire it)
    if (fs) await fs.refreshToken(fs._sa);

    // Save doc + chunks
    console.log("  → Saving document record + chunks to Firestore…");
    const documentId = await saveDocumentAndChunks(fs, uid, project, item, parseResult);
    console.log(`  ✔ Document ID: ${documentId}`);

    // AI extraction via Next.js API
    console.log("  → AI extraction (Gemini → Groq fallback)…");
    let extracted;
    try {
      extracted = await callExtractAPI(parseResult.chunks, item.fileName, item.category, appUrl);
      console.log(`  ✔ Provider: ${extracted.provider}  Tables: ${extracted.tables?.length || 0}  Chainages: ${extracted.chainages?.length || 0}  Structures: ${extracted.structures?.length || 0}`);
    } catch (err) {
      console.error(`  ✗ Extraction API error: ${err.message}`);
      extracted = {
        summary: `Real text from ${item.fileName} (${parseResult.pageCount} pages). AI extraction unavailable — ensure Next.js dev server is running on ${appUrl}.`,
        tables: [], chainages: [], structures: [], quantities: [], designParams: [],
        missingSections: ["AI extraction failed — server not reachable"], provider: "heuristic",
      };
    }

    // Save extracted data
    console.log("  → Saving ExtractedDocumentData…");
    await saveExtractedData(fs, uid, project, documentId, item, extracted);
    console.log("  ✔ Stored\n");

    allExtracted.push({ id: documentId, documentId, projectId: project._id, ownerId: uid,
      fileName: item.fileName, category: item.category, extractedAt: new Date(), ...extracted });
  }

  if (dryRun || allExtracted.length === 0) {
    if (dryRun) console.log("✅ Dry run complete.");
    else console.log("⚠ No documents extracted.");
    return;
  }

  // ── Validation ──
  console.log(`▶ Running validation on ${allExtracted.length} real documents…`);
  let val;
  try {
    val = await callValidationAPI(allExtracted, appUrl);
    console.log(`  ✔ Observations: ${val.observations?.length || 0}  Score: ${val.consistencyScore}`);
  } catch (err) {
    console.error(`  ✗ Validation error: ${err.message}`);
    val = null;
  }

  if (val) {
    if (fs) await fs.refreshToken(fs._sa);
    console.log("  → Saving observations…");
    await saveValidationResults(fs, uid, project, val.observations || [], val.consistencyScore || 0);
    console.log(`  ✔ ${val.observations?.length || 0} observations stored`);
  }

  // ── Summary ──
  console.log("\n╔════════════════════════════════════════════════════════╗");
  console.log("║                 INGESTION COMPLETE ✅                  ║");
  console.log("╚════════════════════════════════════════════════════════╝");
  console.log(`Project ID       : ${project._id}`);
  console.log(`Documents stored : ${allExtracted.length}`);
  console.log(`Observations     : ${val?.observations?.length || 0}`);
  console.log(`Consistency score: ${val?.consistencyScore ?? "N/A"}`);
  console.log(`\n→ ${appUrl}/projects/${project._id}`);
  console.log(`→ ${appUrl}/projects/${project._id}/validation`);
}

main().catch(err => {
  console.error("\n❌ Ingest failed:", err?.message || err);
  process.exit(1);
});
