# DPR-IQ — Technical Architecture & Concept Note
**NHAI Hackathon 8.0 · AI-Powered DPR Review & Validation Platform**

> *"Every page reviewed. Every discrepancy flagged. Every claim backed by evidence."*

---

## 1. Problem Statement
National Highway Detailed Project Reports (DPRs) span thousands of pages across Main DPR Reports, Technical Schedules (Schedule A–D), Bills of Quantities (BOQ), Cost Estimates, and Plan & Profile / TCS Drawings. Manual sample-based review is slow and error-prone, allowing geometric non-compliances (IRC:73, IRC:38, IRC:SP:84), cross-schedule mismatches, and missing sections to slip into bidding and construction.

---

## 2. Solution Architecture

```
PDF / Schedule / BOQ Upload (Firebase Storage)
        │
        ▼
POST /api/documents/parse (pdf-parse, page-aware chunking)
        │
        ▼
Firestore: documents + document_chunks
        │
        ▼
POST /api/documents/extract (Gemini (`GEMINI_MODEL`) + Groq Qwen (`GROQ_MODEL`) fallback)
  ├── Table Extractor
  ├── Chainage, Structure & IRC Design Parameter Extractor
  └── Quantity & Cost Extractor
        │
        ▼
Firestore: extracted_data
        │
        ▼
POST /api/validation/stream (Server-Sent Events)
  ├── Completeness Checker   (NHAI 7-doc matrix + TBD sections)
  ├── Technical Validator    (Deterministic IRC rules + AI audit)
  ├── Schedule Validator     (Schedule A ↔ B ↔ C ↔ D ↔ DPR)
  └── Quantity Verifier      (BOQ arithmetic & rate sanity)
        │
        ▼
Deduplication + Severity Classification + Consistency Score (0–100%)
        │
        ▼
POST /api/report/generate → NHAI-Branded Audit Report + Vector PDF Export
```

---

## 3. Tech Stack
- **Frontend:** Next.js 16 (App Router), TypeScript, Tailwind CSS v4, Framer Motion, Zustand
- **AI / LLM:** Google Gemini (`GEMINI_MODEL`, default `gemini-2.0-flash`) for structured JSON with automatic Groq Qwen (`GROQ_MODEL`, default `qwen/qwen3.8-27b`, Qwen-only) + deterministic IRC/heuristic fallbacks
- **Backend & Auth:** Next.js API Routes (Node.js runtime + SSE streaming), Firebase Auth (Google Sign-In), Cloud Firestore, Firebase Storage
- **PDF Processing:** `pdf-parse` (page-boundary text extraction & overlapping chunker) + `@media print` vector PDF report export

---

## 4. Key Differentiators
1. **Evidence-Linked Observations:** Every finding stores `sourceDoc`, `sourcePage`, `extractedValue`, `requiredValue`, `codeReference`, and `suggestedAction`.
2. **Zero-Dead-End Resilience:** Dual LLM provider failover (Gemini → Groq) backed by deterministic IRC rule checks (`IRC:73-1980`, `IRC:38-1988`, `IRC:SP:84-2019`).
3. **Real NHAI Sample Data Ready:** One-click **Load NH-753B Demo** seeds the actual Gujarat NH-753B corridor (`Ch. 116+670 to 172+900`, Schedules A–D) for instant end-to-end demonstration.
