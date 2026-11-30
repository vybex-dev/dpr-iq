import { NextRequest } from "next/server";
import { guard, readJsonLimited } from "@/lib/server/auth";
import { runValidationPipeline } from "@/lib/ai/validators";
import type { ParsedAlignmentData } from "@/lib/map/kmzParser";
import type { ExtractedDocumentData } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();
  const g = await guard(req, "validation", 10, 60_000);
  if (g.response) return g.response;

  let extractedDocs: ExtractedDocumentData[] = [];
  let pageTextsByDoc: Record<string, Record<number, string>> | undefined;
  let alignmentData: ParsedAlignmentData | null | undefined;
  try {
    const parsed = await readJsonLimited<{
      extractedDocs?: ExtractedDocumentData[];
      pageTextsByDoc?: Record<string, Record<number, string>>;
      alignmentData?: ParsedAlignmentData | null;
    }>(req, 8 * 1024 * 1024);
    if (parsed.response) return parsed.response;
    const body = parsed.data;
    extractedDocs = Array.isArray(body.extractedDocs)
      ? body.extractedDocs
      : [];
    pageTextsByDoc = body.pageTextsByDoc;
    alignmentData = body.alignmentData;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (eventName: string, data: unknown) => {
        const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
        controller.enqueue(encoder.encode(payload));
      };

      try {
        await runValidationPipeline(
          extractedDocs,
          (event) => {
            send(event.type, event);
          },
          { pageTextsByDoc, alignmentData }
        );
      } catch (err) {
        send("error", {
          error:
            err instanceof Error ? err.message : "Validation pipeline failed",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
