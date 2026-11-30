import { NextRequest, NextResponse } from "next/server";
import { guard, readJsonLimited } from "@/lib/server/auth";
import { runValidationPipeline } from "@/lib/ai/validators";
import type { ParsedAlignmentData } from "@/lib/map/kmzParser";
import type { ExtractedDocumentData } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const g = await guard(req, "validation", 10, 60_000);
  if (g.response) return g.response;
  try {
    const parsed = await readJsonLimited<{
      extractedDocs?: ExtractedDocumentData[];
      pageTextsByDoc?: Record<string, Record<number, string>>;
      alignmentData?: ParsedAlignmentData | null;
    }>(req, 8 * 1024 * 1024);
    if (parsed.response) return parsed.response;
    const body = parsed.data;

    if (!body.extractedDocs || !Array.isArray(body.extractedDocs)) {
      return NextResponse.json(
        { error: "Missing 'extractedDocs' array" },
        { status: 400 }
      );
    }

    const result = await runValidationPipeline(body.extractedDocs, undefined, {
      pageTextsByDoc: body.pageTextsByDoc,
      alignmentData: body.alignmentData,
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("Validation run error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Validation run failed",
      },
      { status: 500 }
    );
  }
}
