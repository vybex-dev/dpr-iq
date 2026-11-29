# DPR-IQ — Concept Note, Architecture, Validation Logic & Limitations
**NHAI Hackathon 8.0 · AI-Powered DPR Review & Validation Platform**

> *"Every page reviewed. Every discrepancy flagged. Every claim backed by evidence."*

---

## 1. Concept Note & Problem Statement
National Highway Detailed Project Reports (DPRs) span hundreds to thousands of pages across Main DPR Reports, Technical Schedules (Schedule A–D), Bills of Quantities (BOQ / XLSX), Cost Estimates, and Alignment KMZ/KML files. Manual sample-based review is slow and error-prone, allowing geometric non-compliances (`IRC:73-1980`, `IRC:38-1988`, `IRC:SP:84-2019`, `IRC:5-2015`, `IRC:37-2018`, `MoRTH Spec 2013`), cross-schedule mismatches, BOQ arithmetic errors, and missing sections to slip into EPC/HAM bidding.

**DPR-IQ** combines full-document LLM extraction with deterministic engineering validators, KMZ horizontal geometry checks, strict `"no quote, no finding"` verification, and an officer Accept/Reject/Edit review workflow.

---

## 2. System Architecture

```
PDF / XLSX / KMZ / Schedule Upload (Firebase Storage)
        │
        ▼
POST /api/documents/parse
  ├── PDF: pdf-parse (page-boundary text extraction & chunking)
  └── XLSX/XLS: xlsx (per-sheet tabular row extraction)
        │
        ▼
Firestore: documents + document_chunks
        │
        ▼
POST /api/documents/extract (all pages, batched with bounded concurrency)
  ├── Table Extractor
  ├── Chainage, Structure & IRC Design Parameter Extractor
  └── Quantity & Cost Extractor
  (Gemini `GEMINI_MODEL` → Groq Qwen-only `GROQ_MODEL`; fails loudly on error)
        │
        ▼
Firestore: extracted_data
        │
        ▼
POST /api/validation/stream (Server-Sent Events)
  ├── 1. Completeness Checker   (NHAI 7-doc matrix + TBD/blank sections)
  ├── 2. Technical Validator    (45-rule IRC JSON data pack + KMZ curve check + AI audit)
  ├── 3. Schedule Validator     (Normalized chainage matching A ↔ B ↔ C ↔ D ↔ DPR ↔ BOQ)
  ├── 4. Quantity Verifier      (Deterministic Indian-format BOQ arithmetic + AI audit)
  └── 5. "No Quote, No Finding" (Verifies quote/value on cited page in document_chunks)
        │
        ▼
Deduplication (checkType + title + doc + page + chainage + value)
+ Confidence Scoring + Coverage-Weighted Consistency Score (0–100%)
        │
        ▼
Officer Review Workflow (Accept / Reject / Edit with reviewer name & timestamp)
        │
        ▼
POST /api/report/generate → NHAI-Branded Audit Report + Vector PDF / XLSX Export
```

---

## 3. Tech Stack & Model Configuration
- **Frontend:** Next.js 16 (App Router), TypeScript, Tailwind CSS v4, Framer Motion, Zustand, Leaflet
- **Primary LLM:** Google Gemini (`GEMINI_MODEL`, default `gemini-2.0-flash`) for structured JSON extraction & audit
- **Fallback LLM:** Groq Qwen-only (`GROQ_MODEL`, default `qwen/qwen3.8-27b`; non-Qwen IDs are rejected)
- **Backend & Storage:** Next.js API Routes (Node.js runtime + SSE streaming), Firebase Auth, Cloud Firestore, Firebase Storage
- **Parsers:** `pdf-parse` (PDF), `xlsx` (native Excel), `jszip` + `fast-xml-parser` (KMZ/KML alignment)

---

## 4. Validation Logic

### 4.1 Deterministic IRC / MoRTH Data Pack (`lib/ai/validators/ircRulesData.json` & `ircRules.ts`)
- **45 Rules** across `IRC:73-1980`, `IRC:38-1988`, `IRC:SP:84-2019`, `IRC:5-2015`, `IRC:37-2018`, and `MoRTH Spec 2013`.
- **Context Conditions:** Rules filter by inferred project `terrain` (`plain`, `rolling`, `mountainous`, `steep`), `lanes` (`2`, `4`, `6`, `8`), and `designSpeedKmh`.
- **Unit Normalisation:** Converts `mm`/`cm`/`m`/`km`, `km/h`/`kmph`, `%`/`ratio`, `MPa`/`N/mm²`, and concrete grades (`M30` → `30 MPa`).
- **Word-Boundary & Range Parsing:** Prevents substring false positives (`osd` vs `disposed`) and parses ranges (`1.5 - 3.2%`), `1 in N` gradients (`1 in 25` → `4.0%`), and bridge deck widths (`< 7.5 m`).

### 4.2 Cross-Schedule Chainage Matching (`lib/ai/validators/scheduleValidator.ts`)
Uses `parseChainageKm` (`lib/map/kmzParser.ts`) to normalize `Km 128+450` / `Ch. 142.110` across all documents:
- **Missing / Extra Structures:** Exact match tolerance `±0.05 km` (`50 m`).
- **Chainage Shifts:** Compatible structure types within `0.05–0.25 km` (`50–250 m`).
- **Span & Width Mismatches:** Compares `N x L m` span arrangements (`> 0.5 m`) and widths (`> 0.2 m`).
- **Length Totals & Continuity:** Flags cross-document length mismatches (`> 0.5 km`) and intra-document chainage gaps or overlaps (`> 0.05 km`).

### 4.3 Deterministic BOQ Arithmetic (`lib/ai/validators/quantityValidator.ts`)
- **Indian Number Parser:** Handles `12,34,567.89`, `₹`/`Rs.`/`INR`, `Lakh`/`Lac` (`1e5`), and `Cr`/`Crore` (`1e7`).
- **Checks:** Verifies `quantity × rate ≈ amount` (with Lakh/Crore scale awareness), audits **Sub-total** and **Grand Total** rows against preceding line items, flags duplicate BOQ items, and detects missing quantity/rate on priced items.

### 4.4 KMZ Horizontal Curve Geometry (`lib/map/kmzParser.ts` & `lib/ai/validators/index.ts`)
- Projects alignment centerline coordinates onto a local tangent plane (meters) and fits 3-point circumcircles to extract horizontal curve segments (`startKm`, `endKm`, `lengthM`, `minRadiusM`, `direction`).
- Validates curve radii against `IRC:73-1980 Table 5` minimums for the declared design speed (e.g., `360 m` at `100 km/h`, `230 m` at `80 km/h`) and curve lengths against `150 m` (`IRC:38-1988 Sec 8.2`).

### 4.5 Explainability, Scoring & Officer Review
- **"No Quote, No Finding":** `verifyObservationQuote` checks each finding's quote/value against the cited page in `document_chunks` (or extracted page records) and drops ungrounded findings.
- **Dedup & Coverage Score:** Deduplicates by `(checkType, title, sourceDoc, sourcePage, chainage, extractedValue)` and weights the `0–100%` consistency score by DPR category coverage, signal coverage, and non-heuristic extraction ratio.
- **Officer Workflow:** Findings carry confidence scores (`0–100%`) and support **Accept**, **Reject**, and **Edit** actions persisted with `reviewerName`, `reviewedAt`, and optional `reviewNote`.

---

## 5. Seeded Defect Evaluation (`npm run eval`)
Evaluated on the NH-753B sample extract (`Schedule A`, `Schedule B`, `BOQ_NH753B.xlsx`) with 10 seeded defects across technical, schedule, and BOQ categories plus a clean control baseline:

| Metric | Result |
| :--- | :--- |
| Clean Baseline False Positives | `0` |
| Seeded Defects Detected (TP / Total) | `10 / 10` |
| Secondary / Extra Valid Findings (FP) | `1` (duplicate-doc instance of seeded bridge width defect) |
| Missed Defects (FN) | `0` |
| **Precision** | **90.9%** |
| **Recall** | **100.0%** |
| **F1 Score** | **95.2%** |

---

## 6. Known Limitations
1. **Scanned / Image-Only PDFs:** `pdf-parse` extracts selectable text only; scanned PDFs without an OCR text layer yield minimal text and require OCR/vision preprocessing.
2. **KMZ Horizontal Geometry Only:** The sample KMZ (`564` chainage points at `100 m` spacing) has no elevation (`Z`) profile, so vertical curves (`K`-values) and longitudinal gradients cannot be computed from KMZ. Furthermore, `100 m` point spacing limits curve-fitting precision on short spirals (`< 100 m`) and may smooth sharp local radii.
3. **LLM Extraction Variance:** Multi-page tables spanning page breaks can occasionally split rows across batches; deterministic validators depend on upstream extraction accuracy.
4. **In-Memory / `/tmp` Share Store:** Public report share tokens in `lib/share/shareStore.ts` are stored in `/tmp` + memory and are not persisted across ephemeral serverless cold starts without a database backing.
