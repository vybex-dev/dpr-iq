#!/usr/bin/env node
/**
 * validate-only.mjs
 * Reads existing ExtractedDocumentData from Firestore for a project,
 * runs IRC deterministic + Groq AI validation, saves observations.
 *
 * Usage: node scripts/validate-only.mjs --uid <uid> --project-id <pid>
 */

import { readFile as fsReadFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import https from "node:https";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const NHAI_ROOT = path.resolve(ROOT, "..");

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

function httpsCall(hostname, path, method, headers, body) {
  return new Promise((resolve, reject) => {
    const buf = body ? Buffer.from(typeof body === "string" ? body : JSON.stringify(body)) : Buffer.alloc(0);
    const req = https.request({ hostname, path, method, headers: { ...headers, "Content-Length": buf.length } }, res => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString() }));
    });
    req.on("error", reject);
    if (buf.length) req.write(buf);
    req.end();
  });
}

// JWT token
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

const PROJECT_ID = "dpr-iq-1f27b";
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
  const url = new URL(`${FS_BASE}:runQuery`);
  const res = await httpsCall(url.hostname, url.pathname, "POST",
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
  const url = new URL(`${FS_BASE}/${col}/${id}?${maskParams}`);
  const bodyStr = JSON.stringify(doc);
  const res = await httpsCall(url.hostname, url.pathname + url.search, "PATCH",
    { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" }, bodyStr);
  if (res.status >= 400) throw new Error(`FS PATCH ${col}/${id} → ${res.status}: ${res.text.slice(0, 200)}`);
}

async function fsBatch(writes, token) {
  if (!writes.length) return;
  const url = new URL(`${FS_BASE}:batchWrite`);
  const res = await httpsCall(url.hostname, url.pathname, "POST",
    { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" }, JSON.stringify({ writes }));
  if (res.status >= 400) throw new Error(`FS batchWrite → ${res.status}: ${res.text.slice(0, 200)}`);
}

// Groq
const GROQ_MODEL = process.env.GROQ_MODEL || "qwen/qwen3.8-27b";
async function groqJSON(systemPrompt, userPrompt, retries = 3) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("GROQ_API_KEY not set");
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) { const wait = 20000 * attempt; process.stdout.write(`  [rate-limit, waiting ${wait/1000}s]… `); await sleep(wait); }
    const body = JSON.stringify({ model: GROQ_MODEL, messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }], temperature: 0.1, max_tokens: 6000, response_format: { type: "json_object" } });
    const res = await httpsCall("api.groq.com", "/openai/v1/chat/completions", "POST",
      { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` }, body);
    if (res.status === 429 && attempt < retries) continue;
    if (res.status !== 200) throw new Error(`Groq error ${res.status}: ${res.text.slice(0, 200)}`);
    const j = JSON.parse(res.text);
    const text = j.choices?.[0]?.message?.content;
    if (!text) throw new Error("Groq empty response");
    return JSON.parse(text);
  }
  throw new Error("Groq rate limit exhausted");
}

// Deterministic IRC checks
function ircChecks(docs) {
  const obs = [];
  for (const doc of docs) {
    for (const p of doc.designParams || []) {
      const pLow = (p.parameter || "").toLowerCase();
      const val = parseFloat(p.value);
      if (pLow.includes("design speed") && !isNaN(val) && val < 80) {
        obs.push({ checkType: "technical", severity: "critical", title: `Design Speed (${p.value} km/h) below IRC minimum for 4-lane NH`, description: `${doc.fileName} specifies design speed ${p.value} ${p.unit || "km/h"}, below the 80 km/h minimum / 100 km/h ruling speed required by IRC:73-1980 & IRC:SP:84-2019 for NH.`, sourceDoc: doc.fileName, sourcePage: p.pageNumber ? `Page ${p.pageNumber}` : undefined, extractedValue: `${p.value} km/h`, requiredValue: "100 km/h ruling (80 km/h min)", codeReference: "IRC:73-1980 (Table 2) / IRC:SP:84-2019", suggestedAction: "Submit geometric exception justification or realign curve radii." });
      }
      if ((pLow.includes("right of way") || pLow.includes("row")) && !isNaN(val) && val < 44) {
        obs.push({ checkType: "technical", severity: "major", title: `Existing ROW (${p.value} m) below 45–60 m 4-lane NH requirement`, description: `${doc.fileName} records ROW at ${p.value} m; 4-laning under IRC:SP:84 requires minimum 45 m (60 m desirable).`, sourceDoc: doc.fileName, sourcePage: p.pageNumber ? `Page ${p.pageNumber}` : undefined, extractedValue: `${p.value} m`, requiredValue: "Minimum 45 m (60 m desirable)", codeReference: "IRC:73-1980 (Sec 7) / IRC:SP:84", suggestedAction: "Verify land acquisition awards for the ROW deficit corridor." });
      }
    }
  }
  // Completeness
  const cats = new Set(docs.map(d => d.category));
  for (const cat of ["schedule_a", "schedule_b", "dpr"]) {
    if (!cats.has(cat)) obs.push({ checkType: "completeness", severity: "major", title: `Missing required document: ${cat.replace(/_/g, " ").toUpperCase()}`, description: `No ${cat} document found. Full validation requires Schedule A, Schedule B, and DPR Main Report.`, sourceDoc: "Project Completeness Matrix", extractedValue: "Missing", requiredValue: "Uploaded & parsed", codeReference: "NHAI DPR Submission Checklist", suggestedAction: `Upload the ${cat} PDF and re-run validation.` });
  }
  // Cross-document structure count check
  const withStructures = docs.filter(d => (d.structures || []).length > 0);
  if (withStructures.length >= 2) {
    const counts = withStructures.map(d => ({ name: d.fileName, count: d.structures.length }));
    const mn = Math.min(...counts.map(c => c.count)), mx = Math.max(...counts.map(c => c.count));
    if (mx - mn >= 3) {
      const lo = counts.find(c => c.count === mn), hi = counts.find(c => c.count === mx);
      obs.push({ checkType: "schedule", severity: "major", title: "Structure inventory count variance across documents", description: `${hi.name} lists ${hi.count} structures vs ${lo.name} with ${lo.count}. Bridges, culverts, and grade separators must be reconciled across schedules.`, sourceDoc: `${hi.name} vs ${lo.name}`, extractedValue: `${lo.count} in ${lo.name}`, requiredValue: `${hi.count} in ${hi.name}`, codeReference: "NHAI EPC Schedule A ↔ Schedule B", suggestedAction: "Reconcile structure inventory tables between Schedule A, Schedule B, and DPR structures chapter." });
    }
  }
  return obs;
}

async function aiValidation(docs) {
  const context = docs.map(d => ({ fileName: d.fileName, category: d.category, summary: d.summary, chainages: (d.chainages || []).slice(0, 10), structures: (d.structures || []).slice(0, 12), designParams: (d.designParams || []).slice(0, 10) })).slice(0, 7);
  try {
    const data = await groqJSON(
      `You are a Principal Highway Design Reviewer for NHAI auditing DPR documents against IRC codes (IRC:73-1980, IRC:38-1988, IRC:SP:84-2019, IRC:37-2018, IRC:5-2015).\nGiven extracted design parameters, structures, and summaries, identify: IRC non-compliances, geometric/structural discrepancies, cross-document mismatches (Schedule A ↔ B ↔ C ↔ D ↔ DPR), missing sections, and BOQ quantity concerns.\nReturn strictly valid JSON: {"observations":[{"severity":"critical"|"major"|"minor"|"advisory","checkType":"technical"|"schedule"|"completeness"|"quantity","title":"concise finding title","description":"detailed technical explanation citing exact values and page numbers","sourceDoc":"exact filename","sourcePage":"Page X","extractedValue":"value found in doc","requiredValue":"IRC/NHAI requirement","codeReference":"e.g. IRC:SP:84-2019 Sec 2.2","suggestedAction":"concrete engineering action"}]}\nReport only genuine issues backed by provided data. Max 12 observations.`,
      JSON.stringify(context).slice(0, 24000)
    );
    return Array.isArray(data.observations)
      ? data.observations.filter(o => o.title && o.description).map(o => ({ ...o, checkType: o.checkType || "technical" }))
      : [];
  } catch (e) { console.warn(`\n  ⚠ AI validation warning: ${e.message}`); return []; }
}

function dedup(obs) {
  const seen = new Set();
  return obs.filter(o => {
    const key = `${o.checkType}::${(o.title || "").toLowerCase().trim()}::${(o.sourceDoc || "").toLowerCase().trim()}`;
    if (seen.has(key)) return false; seen.add(key); return true;
  });
}

function computeScore(obs) {
  const c = { critical: 0, major: 0, minor: 0, advisory: 0 };
  for (const o of obs) c[o.severity] = (c[o.severity] || 0) + 1;
  return Math.max(15, Math.min(100, Math.round(100 - (c.critical * 12 + c.major * 6 + c.minor * 2 + c.advisory * 0.5))));
}

async function main() {
  await loadEnv();
  const args = process.argv.slice(2);
  let uid = "", projectId = "";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--uid" && args[i+1]) uid = args[++i];
    if (args[i] === "--project-id" && args[i+1]) projectId = args[++i];
  }
  if (!uid || !projectId) { console.error("Usage: node scripts/validate-only.mjs --uid <uid> --project-id <pid>"); process.exit(1); }

  console.log("╔════════════════════════════════════════════════════════╗");
  console.log("║   NHAI DPR-IQ  —  Validation Pipeline (Real Data)     ║");
  console.log("╚════════════════════════════════════════════════════════╝");
  console.log(`Project: ${projectId}  UID: ${uid}\n`);

  const sa = JSON.parse(await fsReadFile(path.join(NHAI_ROOT, "dpr-iq-1f27b-firebase-adminsdk-fbsvc-b84d096b6c.json"), "utf-8"));
  let token = await getToken(sa);

  // Fetch extracted data
  console.log("▶ Fetching extracted documents from Firestore…");
  const docs = await fsQuery("extracted_data", [["projectId", "==", projectId], ["ownerId", "==", uid]], token);
  console.log(`  ✔ Found ${docs.length} extracted documents`);
  for (const d of docs) console.log(`    - ${d.fileName} (${d.category})  Chainages: ${(d.chainages||[]).length}  Structures: ${(d.structures||[]).length}  Params: ${(d.designParams||[]).length}`);

  if (docs.length === 0) { console.error("❌ No extracted data found. Run the ingest first."); process.exit(1); }

  // Run IRC deterministic checks
  console.log("\n▶ Running IRC deterministic checks…");
  const detObs = ircChecks(docs);
  console.log(`  ✔ ${detObs.length} observations`);

  // Wait before AI validation to avoid rate limits
  console.log("\n▶ Waiting 20s for Groq rate-limit window to reset…");
  await sleep(20000);

  // Run AI validation
  console.log("▶ Running Groq AI validation…");
  token = await getToken(sa);
  const aiObs = await aiValidation(docs);
  console.log(`  ✔ ${aiObs.length} AI observations`);

  // Deduplicate + score
  const allObs = dedup([...detObs, ...aiObs]);
  const score = computeScore(allObs);
  const counts = { critical: 0, major: 0, minor: 0, advisory: 0 };
  for (const o of allObs) counts[o.severity] = (counts[o.severity] || 0) + 1;

  console.log(`\n  Total: ${allObs.length} observations  Score: ${score}`);
  console.log(`  🔴 Critical: ${counts.critical}  🟠 Major: ${counts.major}  🟡 Minor: ${counts.minor}  🔵 Advisory: ${counts.advisory}`);
  for (const o of allObs) console.log(`  [${o.severity.toUpperCase().padEnd(8)}] ${o.title}`);

  // Clear old observations
  token = await getToken(sa);
  console.log("\n▶ Saving observations to Firestore…");
  const existing = await fsQuery("observations", [["projectId", "==", projectId], ["ownerId", "==", uid]], token);
  if (existing.length > 0) {
    const delWrites = existing.map(d => ({ delete: `${FS_DOC_BASE}/observations/${d._id}` }));
    for (let i = 0; i < delWrites.length; i += 400) await fsBatch(delWrites.slice(i, i + 400), token);
    console.log(`  Cleared ${existing.length} old observations`);
  }

  // Write new observations
  for (let i = 0; i < allObs.length; i += 400) {
    const writes = allObs.slice(i, i + 400).map(obs => ({
      update: { name: `${FS_DOC_BASE}/observations/${crypto.randomUUID()}`, fields: fsDoc({ ...obs, projectId, ownerId: uid, status: "open", createdAt: new Date() }).fields },
    }));
    await fsBatch(writes, token);
  }
  console.log(`  ✔ ${allObs.length} observations saved`);

  // Update project
  token = await getToken(sa);
  await fsSet("projects", projectId, { status: "done", consistencyScore: score, observationCount: allObs.length, updatedAt: new Date() }, token);

  console.log("\n╔════════════════════════════════════════════════════════╗");
  console.log("║            VALIDATION COMPLETE ✅                      ║");
  console.log("╚════════════════════════════════════════════════════════╝");
  console.log(`Project ID       : ${projectId}`);
  console.log(`Observations     : ${allObs.length}`);
  console.log(`Consistency score: ${score}`);
  console.log(`\n→ http://localhost:3000/projects/${projectId}/validation`);
}

main().catch(err => { console.error("❌ Validation failed:", err?.message || err); process.exit(1); });
