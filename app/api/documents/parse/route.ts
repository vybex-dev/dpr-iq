import { NextRequest, NextResponse } from "next/server";
import {
  parsePdfBuffer,
  parsePlainTextBuffer,
  parseXlsxBuffer,
} from "@/lib/pdf/parser";

export const runtime = "nodejs";
export const maxDuration = 60;

const ALLOWED_STORAGE_HOSTS = new Set([
  "firebasestorage.googleapis.com",
  "storage.googleapis.com",
]);

function isAllowedFileUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      ALLOWED_STORAGE_HOSTS.has(host) || host.endsWith(".firebasestorage.app")
    );
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";

    let buffer: Buffer;
    let fileName = "document.pdf";
    let fileType = "application/pdf";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!file || !(file instanceof File)) {
        return NextResponse.json(
          { error: "Missing 'file' in multipart form data" },
          { status: 400 }
        );
      }
      fileName = file.name;
      fileType = file.type || fileType;
      const ab = await file.arrayBuffer();
      buffer = Buffer.from(ab);
    } else {
      const body = (await req.json()) as {
        fileURL?: string;
        fileName?: string;
        fileType?: string;
      };

      if (!body.fileURL) {
        return NextResponse.json(
          { error: "Missing 'fileURL' in request body" },
          { status: 400 }
        );
      }

      if (!isAllowedFileUrl(body.fileURL)) {
        return NextResponse.json(
          { error: "Invalid or disallowed 'fileURL' host" },
          { status: 400 }
        );
      }

      fileName = body.fileName || fileName;
      fileType = body.fileType || fileType;

      const fileRes = await fetch(body.fileURL);
      if (!fileRes.ok) {
        return NextResponse.json(
          {
            error: `Failed to fetch file from storage (HTTP ${fileRes.status})`,
          },
          { status: 502 }
        );
      }

      const ab = await fileRes.arrayBuffer();
      buffer = Buffer.from(ab);
    }

    const lowerName = fileName.toLowerCase();
    const isPdf =
      fileType.includes("pdf") || lowerName.endsWith(".pdf");
    const isExcel =
      lowerName.endsWith(".xlsx") ||
      lowerName.endsWith(".xls") ||
      fileType.includes("spreadsheetml") ||
      fileType.includes("ms-excel");
    const isTextLike =
      fileType.startsWith("text/") ||
      lowerName.endsWith(".txt") ||
      lowerName.endsWith(".csv") ||
      lowerName.endsWith(".kml") ||
      lowerName.endsWith(".json");

    let result;
    if (isPdf) {
      result = await parsePdfBuffer(buffer);
    } else if (isExcel) {
      result = parseXlsxBuffer(buffer, fileName);
    } else if (isTextLike) {
      result = parsePlainTextBuffer(buffer, fileName);
    } else {
      // Binary formats like KMZ, XLSX, DWG, or images — store metadata chunk for Phase 3 Gemini Vision/Geo processing
      const metaText = `[Binary/Drawing File] ${fileName} (${fileType || "unknown type"}, ${buffer.byteLength} bytes). Ready for multimodal AI inspection.`;
      result = {
        pageCount: 1,
        totalChars: metaText.length,
        chunks: [
          {
            chunkIndex: 0,
            pageNumber: 1,
            text: metaText,
            charCount: metaText.length,
          },
        ],
        previewText: metaText,
      };
    }

    return NextResponse.json({
      success: true,
      fileName,
      pageCount: result.pageCount,
      totalChars: result.totalChars,
      chunkCount: result.chunks.length,
      chunks: result.chunks,
      previewText: result.previewText,
    });
  } catch (error) {
    console.error("Document parse error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to parse document",
      },
      { status: 500 }
    );
  }
}
