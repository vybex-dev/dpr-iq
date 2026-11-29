import { NextRequest, NextResponse } from "next/server";
import { runValidationPipeline } from "@/lib/ai/validators";
import type { ParsedAlignmentData } from "@/lib/map/kmzParser";
import type { ExtractedDocumentData } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      extractedDocs?: ExtractedDocumentData[];
      pageTextsByDoc?: Record<string, Record<number, string>>;
      alignmentData?: ParsedAlignmentData | null;
    };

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
