import { NextRequest, NextResponse } from "next/server";
import { guard, readJsonLimited } from "@/lib/server/auth";
import {
  parsePdfBuffer,
  parsePlainTextBuffer,
  parseXlsxBuffer,
} from "@/lib/pdf/parser";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_FILE_BYTES = 40 * 1024 * 1024;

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
  const g = await guard(req, "parse", 20, 60_000);
  if (g.response) return g.response;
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
      if (file.size > MAX_FILE_BYTES) {
        return NextResponse.json({ error: "File too large (max 40 MB)" }, { status: 413 });
      }
      fileName = file.name;
      fileType = file.type || fileType;
      const ab = await file.arrayBuffer();
      buffer = Buffer.from(ab);
    } else {
      const parsed = await readJsonLimited<{
        fileURL?: string;
        fileName?: string;
        fileType?: string;
      }>(req, 64 * 1024);
      if (parsed.response) return parsed.response;
      const body = parsed.data;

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

      // No redirects: an allow-listed host must not be able to bounce us to an internal address.
      const fileRes = await fetch(body.fileURL, {
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
      });
      if (!fileRes.ok) {
        return NextResponse.json(
          {
            error: `Failed to fetch file from storage (HTTP ${fileRes.status})`,
          },
          { status: 502 }
        );
      }

      const declared = Number(fileRes.headers.get("content-length") ?? "0");
      if (declared > MAX_FILE_BYTES) {
        return NextResponse.json({ error: "File too large (max 40 MB)" }, { status: 413 });
      }
      const ab = await fileRes.arrayBuffer();
      if (ab.byteLength > MAX_FILE_BYTES) {
        return NextResponse.json({ error: "File too large (max 40 MB)" }, { status: 413 });
      }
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
