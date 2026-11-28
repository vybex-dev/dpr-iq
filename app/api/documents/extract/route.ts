import { NextRequest, NextResponse } from "next/server";
import { extractDocumentIntelligence } from "@/lib/ai/extractors";
import type { InputChunk } from "@/lib/ai/extractors/tableExtractor";
import type { DocumentCategory } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      fileName?: string;
      category?: DocumentCategory;
      chunks?: InputChunk[];
    };

    if (!body.chunks || !Array.isArray(body.chunks)) {
      return NextResponse.json(
        { error: "Missing 'chunks' array in request body" },
        { status: 400 }
      );
    }

    const extracted = await extractDocumentIntelligence(body.chunks, {
      fileName: body.fileName || "document.pdf",
      category: body.category || "other",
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
