#!/usr/bin/env node
/**
 * Upgrade 1 — Real PDF Processing (Standalone — no Next.js server needed)
 * ─────────────────────────────────────────────────────────────────────────────
 * Reads every NHAI PDF, chunks with pdf-parse (wider window for full table rows),
 * runs Groq AI extraction directly (node:https — no sandbox), stores real
 * ExtractedDocumentData + Observations in Firestore via REST + service-account JWT.
 *
 * Run with: node scripts/ingest-real-pdfs.mjs --uid <firebaseUID>
 *           node scripts/ingest-real-pdfs.mjs --dry-run              # parse only
 *
 * Your Firebase UID is in Firebase Console → Authentication → Users
 */

import { readFile as fsReadFile, stat as fsStat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import crypto from "node:crypto";
import https from "node:https";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");       // dpr-iq/
const NHAI_ROOT = path.resolve(ROOT, "..");       // Desktop/NHAI/

// ── Env loader ────────────────────────────────────────────────────────────────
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
  let validateOnly = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--uid" && args[i + 1]) uid = args[++i];
    if (args[i] === "--project-id" && args[i + 1]) existingProjectId = args[++i];
    if (args[i] === "--dry-run") dryRun = true;
    if (args[i] === "--validate-only") validateOnly = true;
  }
  return { uid, existingProjectId, dryRun, validateOnly };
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

// ── PDF chunking (wider window keeps full table rows) ─────────────────────────
const MAX_CHUNK = 2400;
const OVERLAP = 200;

function splitIntoChunks(pageNumber, rawText, startIdx) {
  const cleaned = rawText.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!cleaned) return [];
  if (cleaned.length <= MAX_CHUNK) return [{ chunkIndex: startIdx, pageNumber, text: cleaned, charCount: cleaned.length }];
  const chunks = [];
  let cursor = 0, idx = startIdx;
  while (cursor < cleaned.length) {
    let end = Math.min(cursor + MAX_CHUNK, cleaned.length);
    if (end < cleaned.length) {
      const nl = cleaned.lastIndexOf("\n", end);
      const sp = cleaned.lastIndexOf(" ", end);
      if (nl > cursor + MAX_CHUNK * 0.6) end = nl;
      else if (sp > cursor + MAX_CHUNK * 0.6) end = sp;
    }
    const slice = cleaned.slice(cursor, end).trim();
    if (slice) chunks.push({ chunkIndex: idx++, pageNumber, text: slice, charCount: slice.length });
    if (end >= cleaned.length) break;
    cursor = Math.max(end - OVERLAP, cursor + 1);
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
    pages.forEach((pt, i) => { const pc = splitIntoChunks(i + 1, pt, ci); chunks.push(...pc); ci += pc.length; });
  } else if (data.text?.trim()) {
    chunks.push(...splitIntoChunks(1, data.text, 0));
  }
  return { pageCount: data.numpages || pages.length || 1, chunks };
}

// ── node:https helper ─────────────────────────────────────────────────────────
function httpsPost(hostname, path, headers, body) {
  return new Promise((resolve, reject) => {
    const bodyBuf = typeof body === "string" ? Buffer.from(body) : body;
    const req = https.request({ hostname, path, method: "POST", headers: { ...headers, "Content-Length": bodyBuf.length } }, res => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf-8");
        resolve({ status: res.statusCode, text, json: () => JSON.parse(text) });
      });
    });
    req.on("error", reject);
    req.write(bodyBuf);
    req.end();
  });
}

function httpsGet(hostname, path, headers) {
  return new Promise((resolve, reject) => {
    const req = https.request({ hostname, path, method: "GET", headers }, res => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf-8");
        resolve({ status: res.statusCode, text, json: () => JSON.parse(text) });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

// ── Service-account JWT + Firestore token ─────────────────────────────────────
let _token = "", _tokenExp = 0;

async function getToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  if (_token && now < _tokenExp - 60) return _token;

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

  const body = `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`;
  const res = await httpsPost("oauth2.googleapis.com", "/token",
    { "Content-Type": "application/x-www-form-urlencoded" }, body);
  if (res.status !== 200) throw new Error(`JWT exchange failed: ${res.text}`);
  const j = res.json();
  _token = j.access_token;
  _tokenExp = now + (j.expires_in || 3600);
  return _token;
}

// ── AI Extraction via Groq ────────────────────────────────────────────────────
const GROQ_MODEL = process.env.GROQ_MODEL || "qwen/qwen3.8-27b";

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function groqJSON(systemPrompt, userPrompt, retries = 2) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("GROQ_API_KEY not set");
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) { const wait = 15000 * attempt; process.stdout.write(`  [rate-limit, waiting ${wait/1000}s]… `); await sleep(wait); }
    const body = JSON.stringify({
      model: GROQ_MODEL,
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }],
      temperature: 0.1,
      max_tokens: 6000,
      response_format: { type: "json_object" },
    });
    const res = await httpsPost("api.groq.com", "/openai/v1/chat/completions",
      { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` }, body);
    if (res.status === 429 && attempt < retries) continue;
    if (res.status !== 200) throw new Error(`Groq error ${res.status}: ${res.text.slice(0, 200)}`);
    const j = res.json();
    const text = j.choices?.[0]?.message?.content;
    if (!text) throw new Error("Groq empty response");
    return JSON.parse(text);
  }
  throw new Error("Groq rate limit exhausted after retries");
}

// Extract tables
async function extractTables(chunks, fileName) {
  const sample = chunks.slice(0, 12).map(c => `[Page ${c.pageNumber}]\n${c.text}`).join("\n\n---\n\n").slice(0, 24000);
  try {
    const data = await groqJSON(
      `You are a civil engineering & NHAI DPR document parser.\nExtract tabular data (schedules, chainage tables, structure inventories, geometric design tables, BOQ tables) from the provided pages.\nReturn strictly valid JSON: {"tables":[{"title":"string","pageNumber":number,"headers":["col1"],"rows":[["val1"]]}]}\nKeep rows concise (max 15 rows per table, max 8 tables). If no clear tables: {"tables":[]}`,
      `Document: ${fileName}\n\n${sample}`
    );
    return Array.isArray(data.tables) ? data.tables.filter(t => Array.isArray(t.headers) && t.headers.length > 0) : [];
  } catch { return []; }
}

// Extract chainages, structures, design params
async function extractChainagesAndStructures(chunks, fileName) {
  const sample = chunks.slice(0, 14).map(c => `[Page ${c.pageNumber}]\n${c.text}`).join("\n\n---\n\n").slice(0, 26000);
  try {
    const data = await groqJSON(
      `You are a senior NHAI highway engineer analyzing a Detailed Project Report (DPR) or Technical Schedule.\nExtract:\n1. "summary": 2-3 sentence executive summary.\n2. "chainages": chainage stretches (e.g. Km 0+000 to Km 12+500).\n3. "structures": bridges (major/minor), culverts, ROBs, RUBs, VUPs, flyovers, retaining walls.\n4. "designParams": geometric/pavement design parameters (design speed, ROW, carriageway width, shoulder width, camber, superelevation, gradient, crust thickness, IRC references).\n5. "missingSections": any expected sections appearing blank, "TBD", or missing.\n\nReturn strictly valid JSON:\n{"summary":"string","chainages":[{"startKm":"string","endKm":"string","lengthKm":number,"description":"string","section":"string","pageNumber":number}],"structures":[{"type":"string","chainage":"string","spanArrangement":"string","width":"string","proposedWork":"string","pageNumber":number}],"designParams":[{"parameter":"string","value":"string","unit":"string","ircReference":"string","chainageRange":"string","pageNumber":number}],"missingSections":["string"]}`,
      `Document: ${fileName}\n\n${sample}`
    );
    return {
      summary: data.summary || `Extracted from ${fileName}.`,
      chainages: Array.isArray(data.chainages) ? data.chainages : [],
      structures: Array.isArray(data.structures) ? data.structures : [],
      designParams: Array.isArray(data.designParams) ? data.designParams : [],
      missingSections: Array.isArray(data.missingSections) ? data.missingSections : [],
    };
  } catch (e) {
    // Heuristic chainage fallback
    const found = [];
    const seen = new Set();
    const regex = /(?:km|ch\.?)\s*(\d+\s*\+\s*\d{3})\s*(?:to|-|–)\s*(?:km|ch\.?)?\s*(\d+\s*\+\s*\d{3})/gi;
    for (const chunk of chunks) {
      let match;
      while ((match = regex.exec(chunk.text)) !== null) {
        const startKm = match[1].replace(/\s+/g, "");
        const endKm = match[2].replace(/\s+/g, "");
        const key = `${startKm}-${endKm}`;
        if (!seen.has(key)) { seen.add(key); found.push({ startKm: `Km ${startKm}`, endKm: `Km ${endKm}`, description: "Chainage stretch", pageNumber: chunk.pageNumber }); }
        if (found.length >= 25) break;
      }
    }
    return { summary: `Heuristic extraction for ${fileName} (AI error: ${e.message})`, chainages: found, structures: [], designParams: [], missingSections: [] };
  }
}

// Extract quantities
async function extractQuantities(chunks, fileName) {
  const sample = chunks.slice(0, 10).map(c => `[Page ${c.pageNumber}]\n${c.text}`).join("\n\n---\n\n").slice(0, 20000);
  try {
    const data = await groqJSON(
      `You are a NHAI BOQ quantity surveyor. Extract BOQ/quantity items from NHAI DPR documents.\nReturn strictly valid JSON: {"quantities":[{"itemCode":"string","description":"string","unit":"string","quantity":"string","rate":"string","amount":"string","pageNumber":number}]}\nMax 20 items. If no quantities found: {"quantities":[]}`,
      `Document: ${fileName}\n\n${sample}`
    );
    return Array.isArray(data.quantities) ? data.quantities : [];
  } catch { return []; }
}

// Full extraction pipeline per document
async function extractDocumentIntelligence(chunks, fileName, category) {
  if (chunks.length === 0) {
    return { summary: "No text extracted.", tables: [], chainages: [], structures: [], quantities: [], designParams: [], missingSections: [], provider: "heuristic" };
  }
  const [tables, chainageRes, quantities] = await Promise.all([
    extractTables(chunks, fileName),
    extractChainagesAndStructures(chunks, fileName),
    extractQuantities(chunks, fileName),
  ]);
  return {
    summary: chainageRes.summary,
    tables,
    chainages: chainageRes.chainages,
    structures: chainageRes.structures,
    quantities,
    designParams: chainageRes.designParams,
    missingSections: chainageRes.missingSections,
    provider: "groq",
  };
}

// ── Validation (deterministic IRC rules + Groq) ───────────────────────────────
function runIRCDeterministicChecks(docs) {
  const obs = [];
  const speedDocs = docs.filter(d => d.designParams.some(p => p.parameter.toLowerCase().includes("design speed") && parseFloat(p.value) < 80));
  for (const doc of speedDocs) {
    const p = doc.designParams.find(p => p.parameter.toLowerCase().includes("design speed") && parseFloat(p.value) < 80);
    obs.push({ checkType: "technical", severity: "critical",
      title: `Design Speed (${p.value} km/h) below IRC minimum for 4-lane NH`,
      description: `${doc.fileName} specifies design speed ${p.value} ${p.unit || "km/h"} which is below the 80 km/h minimum / 100 km/h ruling speed required by IRC:73-1980 and IRC:SP:84-2019 for NH.`,
      sourceDoc: doc.fileName, sourcePage: p.pageNumber ? `Page ${p.pageNumber}` : undefined,
      extractedValue: `${p.value} km/h`, requiredValue: "100 km/h ruling (80 km/h minimum)",
      codeReference: "IRC:73-1980 (Table 2) / IRC:SP:84-2019",
      suggestedAction: "Submit geometric exception justification or realign curve radii." });
  }
  const rowDocs = docs.filter(d => d.designParams.some(p => p.parameter.toLowerCase().includes("right of way") && parseFloat(p.value) < 44));
  for (const doc of rowDocs) {
    const p = doc.designParams.find(p => p.parameter.toLowerCase().includes("right of way") && parseFloat(p.value) < 44);
    obs.push({ checkType: "technical", severity: "major",
      title: `Existing ROW (${p.value} m) below 45–60 m 4-lane NH requirement`,
      description: `${doc.fileName} records ROW at ${p.value} m; 4-laning under IRC:SP:84 requires minimum 45 m (60 m desirable).`,
      sourceDoc: doc.fileName, sourcePage: p.pageNumber ? `Page ${p.pageNumber}` : undefined,
      extractedValue: `${p.value} m`, requiredValue: "Minimum 45 m (60 m desirable)",
      codeReference: "IRC:73-1980 (Sec 7) / IRC:SP:84",
      suggestedAction: "Verify land acquisition awards for the ROW deficit corridor." });
  }
  // Completeness — required categories
  const cats = new Set(docs.map(d => d.category));
  const required = ["schedule_a", "schedule_b", "dpr"];
  for (const cat of required) {
    if (!cats.has(cat)) {
      obs.push({ checkType: "completeness", severity: "major",
        title: `Missing required document: ${cat.replace(/_/g, " ").toUpperCase()}`,
        description: `No ${cat} document found in extracted data. Full validation requires Schedule A, Schedule B, and DPR Main Report.`,
        sourceDoc: "Project Completeness Matrix",
        extractedValue: "Missing", requiredValue: "Uploaded & parsed",
        codeReference: "NHAI DPR Submission Checklist",
        suggestedAction: `Upload the ${cat} PDF and re-run validation.` });
    }
  }
  return obs;
}

async function runAIValidation(docs) {
  const context = docs.map(d => ({
    fileName: d.fileName, category: d.category, summary: d.summary,
    chainages: d.chainages.slice(0, 10), structures: d.structures.slice(0, 12),
    designParams: d.designParams.slice(0, 10),
  })).slice(0, 7);
  try {
    const data = await groqJSON(
      `You are a Principal Highway Design Reviewer for NHAI auditing DPR documents against IRC codes (IRC:73-1980, IRC:38-1988, IRC:SP:84-2019, IRC:37-2018, IRC:5-2015).\nGiven extracted design parameters, structures, and summaries from project documents, identify technical/geometric/structural discrepancies, IRC non-compliances, or engineering risks.\nAlso cross-validate Schedule A ↔ B ↔ C ↔ D ↔ DPR for chainage, structure count, and design parameter mismatches.\nReturn strictly valid JSON: {"observations":[{"severity":"critical"|"major"|"minor"|"advisory","checkType":"technical"|"schedule"|"completeness"|"quantity","title":"concise finding","description":"technical explanation citing exact values","sourceDoc":"exact filename","sourcePage":"Page X","extractedValue":"value found","requiredValue":"requirement","codeReference":"IRC clause","suggestedAction":"action"}]}\nOnly report genuine issues backed by provided data (max 10 observations).`,
      JSON.stringify(context).slice(0, 24000)
    );
    return Array.isArray(data.observations)
      ? data.observations.filter(o => o.title && o.description).map(o => ({ ...o, checkType: o.checkType || "technical" }))
      : [];
  } catch (e) {
    console.warn("  AI validation error:", e.message);
    return [];
  }
}

function dedup(obs) {
  const seen = new Set();
  return obs.filter(o => {
    const key = `${o.checkType}::${o.title?.toLowerCase()}::${o.sourceDoc?.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function computeScore(obs) {
  const counts = { critical: 0, major: 0, minor: 0, advisory: 0 };
  for (const o of obs) counts[o.severity] = (counts[o.severity] || 0) + 1;
  const penalty = counts.critical * 12 + counts.major * 6 + counts.minor * 2 + counts.advisory * 0.5;
  return Math.max(15, Math.min(100, Math.round(100 - penalty)));
}

// ── Firestore REST ────────────────────────────────────────────────────────────
const FS_BASE = `https://firestore.googleapis.com/v1/projects/dpr-iq-1f27b/databases/(default)/documents`;
const FS_RUNQUERY = `https://firestore.googleapis.com/v1/projects/dpr-iq-1f27b/databases/(default)/documents:runQuery`;
const FS_BATCHWRITE = `https://firestore.googleapis.com/v1/projects/dpr-iq-1f27b/databases/(default)/documents:batchWrite`;
const FS_DOC_BASE = `projects/dpr-iq-1f27b/databases/(default)/documents`;

function fsVal(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fsVal) } };
  if (typeof v === "object") {
    const f = {};
    for (const [k, val] of Object.entries(v)) f[k] = fsVal(val);
    return { mapValue: { fields: f } };
  }
  return { stringValue: String(v) };
}

function fsDoc(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) if (k !== "_id" && v !== undefined) fields[k] = fsVal(v);
  return { fields };
}

function fromVal(v) {
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return parseInt(v.integerValue, 10);
  if ("doubleValue" in v) return v.doubleValue;
  if ("stringValue" in v) return v.stringValue;
  if ("timestampValue" in v) return new Date(v.timestampValue);
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromVal);
  if ("mapValue" in v) { const o = {}; for (const [k, fv] of Object.entries(v.mapValue.fields || {})) o[k] = fromVal(fv); return o; }
  return null;
}

function fromDoc(doc) {
  const o = { _id: (doc.name || "").split("/").pop() || "" };
  for (const [k, v] of Object.entries(doc.fields || {})) o[k] = fromVal(v);
  return o;
}

async function fsRequest(method, url, token, body) {
  const u = new URL(url);
  const bodyStr = body ? JSON.stringify(body) : undefined;
  const res = await httpsPost(u.hostname, u.pathname + u.search,
    { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
    bodyStr || "");
  if (method === "GET") {
    const r = await httpsGet(u.hostname, u.pathname + u.search, { "Authorization": `Bearer ${token}` });
    if (r.status >= 400) throw new Error(`FS GET ${url} → ${r.status}: ${r.text.slice(0, 200)}`);
    return r.json();
  }
  if (res.status >= 400 && method !== "DELETE") throw new Error(`FS ${method} ${url} → ${res.status}: ${res.text.slice(0, 200)}`);
  return res.status === 204 || !res.text ? null : res.json();
}

async function fsAdd(col, data, token) {
  const url = `${FS_BASE}/${col}`;
  const result = await fsRequest("POST", url, token, fsDoc({ ...data, createdAt: new Date(), updatedAt: new Date() }));
  return result.name.split("/").pop();
}

async function fsSet(col, id, data, token) {
  const clean = {};
  for (const [k, v] of Object.entries(data)) if (k !== "_id" && v !== undefined) clean[k] = v;
  const doc = fsDoc(clean);
  const fields = Object.keys(doc.fields);
  const maskParams = fields.map(f => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join("&");
  const url = `${FS_BASE}/${col}/${id}?${maskParams}`;
  const bodyStr = JSON.stringify(doc);
  const u = new URL(url);
  const res = await httpsPost(u.hostname, u.pathname + u.search,
    { "Authorization": `Bearer ${token}`, "Content-Type": "application/json", "X-HTTP-Method-Override": "PATCH" }, bodyStr);
  // Use PATCH via POST override or direct PATCH
  const patchRes = await new Promise((resolve, reject) => {
    const buf = Buffer.from(bodyStr);
    const req = https.request({ hostname: u.hostname, path: u.pathname + u.search, method: "PATCH",
      headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json", "Content-Length": buf.length } }, r => {
      const chunks = []; r.on("data", c => chunks.push(c)); r.on("end", () => resolve({ status: r.statusCode, text: Buffer.concat(chunks).toString() }));
    });
    req.on("error", reject); req.write(buf); req.end();
  });
  if (patchRes.status >= 400) throw new Error(`FS PATCH ${col}/${id} → ${patchRes.status}: ${patchRes.text.slice(0, 300)}`);
}

async function fsGet(col, id, token) {
  const u = new URL(`${FS_BASE}/${col}/${id}`);
  const r = await new Promise((resolve, reject) => {
    const req = https.request({ hostname: u.hostname, path: u.pathname, method: "GET",
      headers: { "Authorization": `Bearer ${token}` } }, res => {
      const chunks = []; res.on("data", c => chunks.push(c)); res.on("end", () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString() }));
    });
    req.on("error", reject); req.end();
  });
  if (r.status === 404) return null;
  if (r.status >= 400) throw new Error(`FS GET ${col}/${id} → ${r.status}`);
  return fromDoc(JSON.parse(r.text));
}

async function fsQuery(col, filters, token) {
  const where = filters.map(([f, op, val]) => ({ fieldFilter: { field: { fieldPath: f }, op: op === "==" ? "EQUAL" : op, value: fsVal(val) } }));
  const body = { structuredQuery: { from: [{ collectionId: col }], where: where.length === 1 ? where[0] : { compositeFilter: { op: "AND", filters: where } } } };
  const u = new URL(FS_RUNQUERY);
  const bodyStr = JSON.stringify(body);
  const result = await new Promise((resolve, reject) => {
    const buf = Buffer.from(bodyStr);
    const req = https.request({ hostname: u.hostname, path: u.pathname, method: "POST",
      headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json", "Content-Length": buf.length } }, res => {
      const chunks = []; res.on("data", c => chunks.push(c)); res.on("end", () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString() }));
    });
    req.on("error", reject); req.write(buf); req.end();
  });
  if (result.status >= 400) throw new Error(`FS query ${col} → ${result.status}: ${result.text.slice(0, 200)}`);
  const arr = JSON.parse(result.text);
  return (Array.isArray(arr) ? arr : []).filter(r => r.document).map(r => fromDoc(r.document));
}

async function fsBatch(writes, token) {
  if (!writes.length) return;
  const u = new URL(FS_BATCHWRITE);
  const bodyStr = JSON.stringify({ writes });
  await new Promise((resolve, reject) => {
    const buf = Buffer.from(bodyStr);
    const req = https.request({ hostname: u.hostname, path: u.pathname, method: "POST",
      headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json", "Content-Length": buf.length } }, res => {
      const chunks = []; res.on("data", c => chunks.push(c)); res.on("end", () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString() }));
    });
    req.on("error", reject); req.write(buf); req.end();
  });
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  await loadEnv();
  const { uid, existingProjectId, dryRun, validateOnly } = parseArgs();
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "dpr-iq-1f27b";

  if (!uid && !dryRun) {
    console.error("❌  --uid <firebaseUID> required (or set INGEST_UID env var)");
    console.error("    Find it: Firebase Console → Authentication → Users");
    process.exit(1);
  }

  console.log("╔════════════════════════════════════════════════════════╗");
  console.log("║   NHAI DPR-IQ  —  Real PDF Ingestion Pipeline         ║");
  console.log("╚════════════════════════════════════════════════════════╝");
  console.log(`Mode    : ${dryRun ? "DRY RUN (parse only)" : "LIVE (AI + Firestore)"}`);
  console.log(`UID     : ${uid || "(dry-run, skipped)"}`);
  console.log(`PDFs    : ${PDF_CATALOG.length} files\n`);

  // ── Load service account + get token ──
  let sa = null, token = null;
  if (!dryRun) {
    console.log("▶ Loading service account & getting Firestore token…");
    sa = JSON.parse(await fsReadFile(path.join(NHAI_ROOT, "dpr-iq-1f27b-firebase-adminsdk-fbsvc-b84d096b6c.json"), "utf-8"));
    token = await getToken(sa);
    console.log("  ✔ Authenticated\n");
  }

  // ── Create / fetch project ──
  let project = { _id: existingProjectId };
  if (!dryRun && token && uid) {
    console.log("▶ Setting up project record…");
    if (existingProjectId) {
      const existing = await fsGet("projects", existingProjectId, token);
      if (existing) { project = existing; console.log(`  ↳ Reusing project: ${existingProjectId}`); }
      else existingProjectId && (project._id = "");
    }
    if (!project._id) {
      project._id = await fsAdd("projects", {
        name: "Upgradation of NH-753B (GJ/MH Border–Sagbara–Netrang) [REAL DATA]",
        highwayCode: "NH-753B",
        description: "4-Laning of Design Ch. 116+670 to 172+900 (56.23 km) on HAM — ingested from real NHAI PDFs.",
        ownerId: uid, status: "processing", consistencyScore: 0, documentCount: 0, observationCount: 0,
      }, token);
      console.log(`  ↳ Created project: ${project._id}`);
    }
    console.log("");
  }

  const allExtracted = [];

  // ── Process each PDF ──
  for (const item of PDF_CATALOG) {
    console.log(`▶ [${item.category.toUpperCase().padEnd(12)}] ${item.fileName}`);

    try { await fsStat(item.absPath); } catch {
      console.warn(`  ⚠ File not found: ${item.absPath}\n`); continue;
    }

    // Parse
    process.stdout.write("  → Parsing PDF… ");
    const buffer = await fsReadFile(item.absPath);
    const parseResult = await parsePdf(buffer);
    if (parseResult.chunks.length === 0) parseResult.chunks.push({ chunkIndex: 0, pageNumber: 1, text: `[Scanned PDF] ${item.fileName}`, charCount: 50 });
    console.log(`Pages: ${parseResult.pageCount}  Chunks: ${parseResult.chunks.length}  Chars: ${parseResult.chunks.reduce((a, c) => a + c.charCount, 0).toLocaleString()}`);
    console.log(`  Preview: "${parseResult.chunks[0]?.text?.slice(0, 180).replace(/\n/g, " ")}…"`);

    if (dryRun) { console.log("  [dry-run] Skipping AI + Firestore\n"); continue; }

    // Refresh token before writes
    token = await getToken(sa);

    // Save doc record
    process.stdout.write("  → Saving document record… ");
    const stat = await fsStat(item.absPath);
    const docId = await fsAdd("documents", {
      projectId: project._id, ownerId: uid,
      fileName: item.fileName, fileType: "application/pdf",
      fileURL: `local://${item.absPath}`, storagePath: item.absPath,
      fileSizeBytes: stat.size, category: item.category, status: "parsing",
      pageCount: parseResult.pageCount, chunkCount: parseResult.chunks.length, uploadedAt: new Date(),
    }, token);
    console.log(`ID: ${docId}`);

    // Update project documentCount
    const proj = await fsGet("projects", project._id, token);
    await fsSet("projects", project._id, { documentCount: (proj?.documentCount || 0) + 1, updatedAt: new Date() }, token);

    // Save chunks
    process.stdout.write(`  → Saving ${parseResult.chunks.length} chunks… `);
    for (let i = 0; i < parseResult.chunks.length; i += 400) {
      const slice = parseResult.chunks.slice(i, i + 400);
      const writes = slice.map(chunk => ({
        update: {
          name: `${FS_DOC_BASE}/document_chunks/${crypto.randomUUID()}`,
          fields: fsDoc({ documentId: docId, projectId: project._id, ownerId: uid, chunkIndex: chunk.chunkIndex, pageNumber: chunk.pageNumber, text: chunk.text, charCount: chunk.charCount, createdAt: new Date() }).fields,
        },
      }));
      await fsBatch(writes, token);
      process.stdout.write(`${Math.min(i + 400, parseResult.chunks.length)}/${parseResult.chunks.length} `);
    }
    console.log("✔");

    // AI extraction
    process.stdout.write("  → AI extraction (Groq)… ");
    let extracted;
    try {
      extracted = await extractDocumentIntelligence(parseResult.chunks, item.fileName, item.category);
      console.log(`Provider: ${extracted.provider}  Tables: ${extracted.tables.length}  Chainages: ${extracted.chainages.length}  Structures: ${extracted.structures.length}  Params: ${extracted.designParams.length}`);
    } catch (err) {
      console.error(`✗ ${err.message}`);
      extracted = { summary: `Real text from ${item.fileName}. AI fallback.`, tables: [], chainages: [], structures: [], quantities: [], designParams: [], missingSections: ["AI error"], provider: "heuristic" };
    }

    // Save extracted data
    token = await getToken(sa);
    process.stdout.write("  → Saving ExtractedDocumentData… ");
    await fsSet("extracted_data", docId, {
      documentId: docId, projectId: project._id, ownerId: uid,
      fileName: item.fileName, category: item.category,
      summary: extracted.summary, tables: extracted.tables, chainages: extracted.chainages,
      structures: extracted.structures, quantities: extracted.quantities,
      designParams: extracted.designParams, missingSections: extracted.missingSections,
      provider: extracted.provider, extractedAt: new Date(),
    }, token);
    await fsSet("documents", docId, { status: "extracted", extractedAt: new Date() }, token);
    console.log("✔");

    allExtracted.push({ id: docId, documentId: docId, projectId: project._id, ownerId: uid, fileName: item.fileName, category: item.category, extractedAt: new Date(), ...extracted });
    console.log("");
  }

  if (dryRun || allExtracted.length === 0) {
    console.log(dryRun ? "✅ Dry run complete." : "⚠ No documents extracted.");
    return;
  }

  // ── Validation ──
  console.log(`▶ Running validation on ${allExtracted.length} real docs…`);
  // Brief pause so Groq ITPM window resets after heavy extraction
  await sleep(20000);
  const deterministicObs = runIRCDeterministicChecks(allExtracted);
  console.log(`  Deterministic checks: ${deterministicObs.length} observations`);
  const aiObs = await runAIValidation(allExtracted);
  console.log(`  AI checks: ${aiObs.length} observations`);
  const allObs = dedup([...deterministicObs, ...aiObs]);
  const score = computeScore(allObs);
  const counts = { critical: 0, major: 0, minor: 0, advisory: 0 };
  for (const o of allObs) counts[o.severity] = (counts[o.severity] || 0) + 1;
  console.log(`  Total: ${allObs.length} observations  Score: ${score}`);
  console.log(`  Critical: ${counts.critical}  Major: ${counts.major}  Minor: ${counts.minor}  Advisory: ${counts.advisory}`);

  // Save observations
  token = await getToken(sa);
  process.stdout.write("  → Clearing old observations… ");
  const existing = await fsQuery("observations", [["projectId", "==", project._id], ["ownerId", "==", uid]], token);
  if (existing.length > 0) {
    const delWrites = existing.map(d => ({ delete: `${FS_DOC_BASE}/observations/${d._id}` }));
    for (let i = 0; i < delWrites.length; i += 400) await fsBatch(delWrites.slice(i, i + 400), token);
  }
  console.log(`cleared ${existing.length}`);

  process.stdout.write(`  → Writing ${allObs.length} observations… `);
  for (let i = 0; i < allObs.length; i += 400) {
    const writes = allObs.slice(i, i + 400).map(obs => ({
      update: {
        name: `${FS_DOC_BASE}/observations/${crypto.randomUUID()}`,
        fields: fsDoc({ ...obs, projectId: project._id, ownerId: uid, status: "open", createdAt: new Date() }).fields,
      },
    }));
    await fsBatch(writes, token);
    process.stdout.write(`${Math.min(i + 400, allObs.length)}/${allObs.length} `);
  }
  console.log("✔");

  // Final project update
  token = await getToken(sa);
  const projFinal = await fsGet("projects", project._id, token);
  await fsSet("projects", project._id, { ...projFinal, status: "done", consistencyScore: score, observationCount: allObs.length, updatedAt: new Date() }, token);

  // ── Summary ──
  console.log("\n╔════════════════════════════════════════════════════════╗");
  console.log("║            INGESTION COMPLETE ✅                       ║");
  console.log("╚════════════════════════════════════════════════════════╝");
  console.log(`Project ID       : ${project._id}`);
  console.log(`Documents stored : ${allExtracted.length}`);
  console.log(`Observations     : ${allObs.length}`);
  console.log(`Consistency score: ${score}`);
  console.log(`\nOpen in browser:`);
  console.log(`  http://localhost:3000/projects/${project._id}`);
  console.log(`  http://localhost:3000/projects/${project._id}/validation`);
}

main().catch(err => { console.error("\n❌ Ingest failed:", err?.message || err); process.exit(1); });
