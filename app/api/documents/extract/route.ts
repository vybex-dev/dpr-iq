import { NextRequest, NextResponse } from "next/server";
import { guard, readJsonLimited } from "@/lib/server/auth";
import { extractDocumentIntelligence } from "@/lib/ai/extractors";
import type { InputChunk } from "@/lib/ai/extractors/tableExtractor";
import type { DocumentCategory } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const g = await guard(req, "extract", 12, 60_000);
  if (g.response) return g.response;
  try {
    const parsed = await readJsonLimited<{
      fileName?: string;
      category?: DocumentCategory;
      chunks?: InputChunk[];
      sampling?: { coveragePct?: number; warnings?: string[] };
    }>(req, 8 * 1024 * 1024);
    if (parsed.response) return parsed.response;
    const body = parsed.data;

    if (!body.chunks || !Array.isArray(body.chunks)) {
      return NextResponse.json(
        { error: "Missing 'chunks' array in request body" },
        { status: 400 }
      );
    }

    const extracted = await extractDocumentIntelligence(body.chunks, {
      fileName: body.fileName || "document.pdf",
      category: body.category || "other",
      sampling: {
        coveragePct:
          typeof body.sampling?.coveragePct === "number"
            ? Math.max(0, Math.min(100, body.sampling.coveragePct))
            : 100,
        warnings: Array.isArray(body.sampling?.warnings)
          ? body.sampling!.warnings!.filter((w) => typeof w === "string").slice(0, 5).map((w) => w.slice(0, 300))
          : [],
      },
    });

    return NextResponse.json({
      success: true,
      extracted,
    });
  } catch (error) {
    console.error("AI extraction error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to extract document intelligence",
      },
      { status: 500 }
    );
  }
}
