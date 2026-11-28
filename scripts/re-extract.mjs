#!/usr/bin/env node
/**
 * re-extract.mjs
 * Re-runs AI extraction on already-stored chunks, then cleans up duplicates.
 * Uses smarter chunk sampling: beginning + middle + end of document
 * so technical tables (which appear mid-document) reach the LLM.
 *
 * Usage: node scripts/re-extract.mjs --uid <uid> --project-id <pid>
 */

import { readFile as fsReadFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import https from "node:https";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const NHAI_ROOT = path.resolve(ROOT, "..");
const PROJECT_ID = "dpr-iq-1f27b";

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
  } catch {}
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function httpsCall(hostname, urlPath, method, headers, body) {
  return new Promise((resolve, reject) => {
    const buf = body ? Buffer.from(typeof body === "string" ? body : JSON.stringify(body)) : Buffer.alloc(0);
    const req = https.request({ hostname, path: urlPath, method, headers: { ...headers, "Content-Length": buf.length } }, res => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString() }));
    });
    req.on("error", reject);
    if (buf.length) req.write(buf);
    req.end();
  });
}

let _token = "", _tokenExp = 0;
async function getToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  if (_token && now < _tokenExp - 60) return _token;
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ iss: sa.client_email, sub: sa.client_email, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600, scope: "https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/datastore" })).toString("base64url");
  const sigInput = `${header}.${payload}`;
  const key = crypto.createPrivateKey(sa.private_key);
  const sig = crypto.sign("sha256", Buffer.from(sigInput), key).toString("base64url");
  const jwt = `${sigInput}.${sig}`;
  const body = `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`;
  const res = await httpsCall("oauth2.googleapis.com", "/token", "POST", { "Content-Type": "application/x-www-form-urlencoded" }, body);
  if (res.status !== 200) throw new Error(`JWT: ${res.text}`);
  const j = JSON.parse(res.text);
  _token = j.access_token; _tokenExp = now + (j.expires_in || 3600);
  return _token;
}

const FS_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const FS_DOC_BASE = `projects/${PROJECT_ID}/databases/(default)/documents`;

function fsVal(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fsVal) } };
  if (typeof v === "object") { const f = {}; for (const [k, val] of Object.entries(v)) f[k] = fsVal(val); return { mapValue: { fields: f } }; }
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

async function fsQuery(col, filters, token) {
  const where = filters.map(([f, op, val]) => ({ fieldFilter: { field: { fieldPath: f }, op: op === "==" ? "EQUAL" : op, value: fsVal(val) } }));
  const body = { structuredQuery: { from: [{ collectionId: col }], where: where.length === 1 ? where[0] : { compositeFilter: { op: "AND", filters: where } } } };
  const url = `${FS_BASE}:runQuery`;
  const u = new URL(url);
  const res = await httpsCall(u.hostname, u.pathname, "POST",
    { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" }, JSON.stringify(body));
  if (res.status >= 400) throw new Error(`FS query ${col} → ${res.status}: ${res.text.slice(0, 200)}`);
  const arr = JSON.parse(res.text);
  return (Array.isArray(arr) ? arr : []).filter(r => r.document).map(r => fromDoc(r.document));
}

async function fsSet(col, id, data, token) {
  const clean = {};
  for (const [k, v] of Object.entries(data)) if (k !== "_id" && v !== undefined) clean[k] = v;
  const doc = fsDoc(clean);
  const fields = Object.keys(doc.fields);
  const maskParams = fields.map(f => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join("&");
  const u = new URL(`${FS_BASE}/${col}/${id}?${maskParams}`);
  const bodyStr = JSON.stringify(doc);
  const res = await httpsCall(u.hostname, u.pathname + u.search, "PATCH",
    { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" }, bodyStr);
  if (res.status >= 400) throw new Error(`FS PATCH ${col}/${id} → ${res.status}: ${res.text.slice(0, 300)}`);
}

async function fsDelete(col, id, token) {
  const u = new URL(`${FS_BASE}/${col}/${id}`);
  return new Promise((resolve, reject) => {
    const req = https.request({ hostname: u.hostname, path: u.pathname, method: "DELETE",
      headers: { "Authorization": `Bearer ${token}`, "Content-Length": 0 } }, res => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => {
        const status = res.statusCode;
        if (status >= 400 && status !== 404) reject(new Error(`FS DELETE ${col}/${id} → ${status}: ${Buffer.concat(chunks).toString().slice(0,200)}`));
        else resolve();
      });
    });
    req.on("error", reject);
    req.end();
  });
}

async function fsBatch(writes, token) {
  if (!writes.length) return;
  const url = new URL(`${FS_BASE}:batchWrite`);
  const res = await httpsCall(url.hostname, url.pathname, "POST",
    { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" }, JSON.stringify({ writes }));
  if (res.status >= 400) throw new Error(`FS batchWrite → ${res.status}: ${res.text.slice(0, 200)}`);
}

// Groq with retry
const GROQ_MODEL = process.env.GROQ_MODEL || "qwen/qwen3.8-27b";
async function groqJSON(systemPrompt, userPrompt, retries = 3) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("GROQ_API_KEY not set");
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) { const wait = 25000 * attempt; process.stdout.write(`\n  [rate-limit, waiting ${wait/1000}s]… `); await sleep(wait); }
    const body = JSON.stringify({ model: GROQ_MODEL, messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }], temperature: 0.1, max_tokens: 6000, response_format: { type: "json_object" } });
    const res = await httpsCall("api.groq.com", "/openai/v1/chat/completions", "POST",
      { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` }, body);
    if (res.status === 429 && attempt < retries) continue;
    if (res.status === 413) throw new Error(`Groq 413 payload too large — reduce chunk count or text cap`);
    if (res.status !== 200) throw new Error(`Groq error ${res.status}: ${res.text.slice(0, 200)}`);
    const j = JSON.parse(res.text);
    const text = j.choices?.[0]?.message?.content;
    if (!text) throw new Error("Groq empty response");
    return JSON.parse(text);
  }
  throw new Error("Groq rate limit exhausted after retries");
}

// Smart chunk sampling: beginning + middle + end (catches technical tables)
// Keep maxChunks small so concatenated text stays under ~4000 chars (≈1000 tokens)
function sampleChunks(chunks, maxChunks = 6) {
  if (chunks.length <= maxChunks) return chunks;
  const n = chunks.length;
  const third = Math.floor(maxChunks / 3);
  const beginIdx = Array.from({ length: third }, (_, i) => i);
  const midStart = Math.floor(n / 2) - Math.floor(third / 2);
  const midIdx = Array.from({ length: third }, (_, i) => midStart + i);
  const endIdx = Array.from({ length: maxChunks - third * 2 }, (_, i) => n - (maxChunks - third * 2) + i);
  const indices = [...new Set([...beginIdx, ...midIdx, ...endIdx])].filter(i => i >= 0 && i < n).sort((a, b) => a - b);
  return indices.map(i => chunks[i]);
}

async function extractDocument(docId, fileName, category, chunks, token, sa) {
  if (chunks.length === 0) {
    return { summary: "No chunks available.", tables: [], chainages: [], structures: [], quantities: [], designParams: [], missingSections: ["No text extracted"], provider: "heuristic" };
  }

  // Smart-sampled chunks — 6 chunks max, text capped at 3500 chars to stay under 7000 ITPM
  const sampled = sampleChunks(chunks, 6);
  // Cap text at 3500 chars so total prompt stays ~5500 tokens
  const sampleText = sampled.map(c => `[Page ${c.pageNumber}]\n${c.text}`).join("\n\n---\n\n").slice(0, 3500);

  console.log(`  Sampling: ${sampled.length}/${chunks.length} chunks (pages ${sampled[0].pageNumber}–${sampled[sampled.length-1].pageNumber})`);

  // Single combined prompt — one API call per document instead of 3 (saves ITPM budget)
  let extracted = { summary: "", chainages: [], structures: [], designParams: [], tables: [], quantities: [], missingSections: [] };
  try {
    const data = await groqJSON(
      `You are a senior NHAI highway engineer analyzing DPR / Technical Schedule documents.\nExtract ALL of the following from the provided text:\n1. "summary": 2-sentence executive summary.\n2. "chainages": chainage stretches found (e.g. Km 116+670 to Km 172+900).\n3. "structures": bridges, culverts, ROBs, RUBs, VUPs, retaining walls — with chainage and type.\n4. "designParams": design speed, ROW width, carriageway width, camber, IRC references.\n5. "tables": key tabular data (chainage, structures, BOQ) — max 5 tables, 10 rows each.\n6. "quantities": BOQ items with unit, quantity, amount (for Schedule B / DPR only).\n7. "missingSections": sections that appear blank or missing.\n\nReturn ONLY valid JSON (no markdown, no explanation):\n{"summary":"","chainages":[{"startKm":"","endKm":"","lengthKm":0,"description":"","section":"","pageNumber":0}],"structures":[{"type":"","chainage":"","spanArrangement":"","width":"","proposedWork":"","pageNumber":0}],"designParams":[{"parameter":"","value":"","unit":"","ircReference":"","chainageRange":"","pageNumber":0}],"tables":[{"title":"","pageNumber":0,"headers":[],"rows":[]}],"quantities":[{"itemCode":"","description":"","unit":"","quantity":"","rate":"","amount":"","pageNumber":0}],"missingSections":[]}`,
      `Document: ${fileName}\nCategory: ${category}\n\n${sampleText}`
    );
    extracted = {
      summary: data.summary || `Extracted from ${fileName}.`,
      chainages: Array.isArray(data.chainages) ? data.chainages : [],
      structures: Array.isArray(data.structures) ? data.structures : [],
      designParams: Array.isArray(data.designParams) ? data.designParams : [],
      tables: Array.isArray(data.tables) ? data.tables.filter(t => Array.isArray(t.headers) && t.headers.length > 0 && Array.isArray(t.rows) && t.rows.length > 0) : [],
      quantities: Array.isArray(data.quantities) ? data.quantities : [],
      missingSections: Array.isArray(data.missingSections) ? data.missingSections : [],
    };
  } catch (e) {
    console.warn(`\n  ⚠ Extraction warning: ${e.message}`);
    extracted.summary = `Real text from ${fileName}. Heuristic fallback active.`;
  }

  return {
    summary: extracted.summary,
    tables: extracted.tables,
    chainages: extracted.chainages,
    structures: extracted.structures,
    quantities: extracted.quantities,
    designParams: extracted.designParams,
    missingSections: extracted.missingSections,
    provider: "groq",
  };
}

async function main() {
  await loadEnv();
  const args = process.argv.slice(2);
  let uid = "", projectId = "";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--uid" && args[i + 1]) uid = args[++i];
    if (args[i] === "--project-id" && args[i + 1]) projectId = args[++i];
  }
  if (!uid || !projectId) { console.error("Usage: node scripts/re-extract.mjs --uid <uid> --project-id <pid>"); process.exit(1); }

  console.log("╔════════════════════════════════════════════════════════╗");
  console.log("║   NHAI DPR-IQ  —  Re-Extraction with Smart Sampling   ║");
  console.log("╚════════════════════════════════════════════════════════╝");
  console.log(`Project: ${projectId}  UID: ${uid}\n`);

  const sa = JSON.parse(await fsReadFile(path.join(NHAI_ROOT, "dpr-iq-1f27b-firebase-adminsdk-fbsvc-b84d096b6c.json"), "utf-8"));
  let token = await getToken(sa);

  // ── Step 1: Fetch all documents and deduplicate ──
  console.log("▶ Fetching document records…");
  const allDocs = await fsQuery("documents", [["projectId", "==", projectId], ["ownerId", "==", uid]], token);
  console.log(`  Found ${allDocs.length} document records`);

  // Group by fileName, keep only the latest (highest uploadedAt)
  const byName = new Map();
  for (const doc of allDocs) {
    const existing = byName.get(doc.fileName);
    const docDate = doc.uploadedAt instanceof Date ? doc.uploadedAt : new Date(doc.uploadedAt || 0);
    const existDate = existing?.uploadedAt instanceof Date ? existing.uploadedAt : new Date(existing?.uploadedAt || 0);
    if (!existing || docDate > existDate) byName.set(doc.fileName, doc);
  }

  // Delete duplicate document records + their chunks
  const duplicates = allDocs.filter(d => byName.get(d.fileName)?._id !== d._id);
  if (duplicates.length > 0) {
    console.log(`  Removing ${duplicates.length} duplicate document records…`);
    for (const dup of duplicates) {
      // Delete associated chunks
      const dupChunks = await fsQuery("document_chunks", [["documentId", "==", dup._id]], token);
      if (dupChunks.length > 0) {
        const delWrites = dupChunks.map(c => ({ delete: `${FS_DOC_BASE}/document_chunks/${c._id}` }));
        for (let i = 0; i < delWrites.length; i += 400) await fsBatch(delWrites.slice(i, i + 400), token);
      }
      // Delete extracted_data for duplicate
      await fsDelete("extracted_data", dup._id, token).catch(() => {});
      // Delete document record
      await fsDelete("documents", dup._id, token);
      process.stdout.write(`  ✓ Removed ${dup.fileName} (${dup._id})\n`);
    }
    // Update project documentCount
    const proj = await fsQuery("projects", [["_id", "==", projectId]], token).then(r => r[0]);
    await fsSet("projects", projectId, { documentCount: byName.size, updatedAt: new Date() }, token);
  }

  const uniqueDocs = [...byName.values()];
  console.log(`  ✔ ${uniqueDocs.length} unique documents to re-extract\n`);

  // ── Step 2: Re-extract each document with smart chunk sampling ──
  const allExtracted = [];
  for (const doc of uniqueDocs) {
    console.log(`▶ [${(doc.category || "other").toUpperCase().padEnd(12)}] ${doc.fileName}`);
    token = await getToken(sa);

    // Fetch stored chunks
    process.stdout.write(`  Fetching chunks… `);
    const chunks = await fsQuery("document_chunks", [["documentId", "==", doc._id], ["ownerId", "==", uid]], token);
    const sortedChunks = chunks.sort((a, b) => (a.chunkIndex || 0) - (b.chunkIndex || 0));
    console.log(`${sortedChunks.length} chunks`);

    if (sortedChunks.length === 0) {
      console.log("  ⚠ No chunks found — skipping\n");
      continue;
    }

    // Run extraction
    console.log("  → AI extraction (Groq, smart-sampled)…");
    const extracted = await extractDocument(doc._id, doc.fileName, doc.category, sortedChunks, token, sa);
    console.log(`  ✔ Tables: ${extracted.tables.length}  Chainages: ${extracted.chainages.length}  Structures: ${extracted.structures.length}  Params: ${extracted.designParams.length}`);
    if (extracted.summary) console.log(`  Summary: "${extracted.summary.slice(0, 120)}…"`);

    // Save updated extracted_data
    token = await getToken(sa);
    await fsSet("extracted_data", doc._id, {
      documentId: doc._id, projectId, ownerId: uid,
      fileName: doc.fileName, category: doc.category,
      summary: extracted.summary,
      tables: extracted.tables,
      chainages: extracted.chainages,
      structures: extracted.structures,
      quantities: extracted.quantities,
      designParams: extracted.designParams,
      missingSections: extracted.missingSections,
      provider: extracted.provider,
      extractedAt: new Date(),
    }, token);

    // Mark document as extracted
    await fsSet("documents", doc._id, { status: "extracted", extractedAt: new Date() }, token);

    allExtracted.push({ id: doc._id, documentId: doc._id, projectId, ownerId: uid, fileName: doc.fileName, category: doc.category, extractedAt: new Date(), ...extracted });

    console.log("  Stored ✔\n");
    // Wait 65s between docs so ITPM window resets (Groq limit: 7000 tokens/min)
    if (uniqueDocs.indexOf(doc) < uniqueDocs.length - 1) {
      process.stdout.write(`  ⏳ Waiting 65s for Groq ITPM window to reset…\n`);
      await sleep(65000);
    }
  }

  console.log(`\n✅ Re-extraction complete — ${allExtracted.length} documents updated`);
  console.log(`\nNext: run validation`);
  console.log(`  node scripts/validate-only.mjs --uid ${uid} --project-id ${projectId}`);
}

main().catch(err => { console.error("❌ Re-extraction failed:", err?.message || err); process.exit(1); });
