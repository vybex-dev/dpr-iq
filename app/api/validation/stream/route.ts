import { NextRequest } from "next/server";
import { runValidationPipeline } from "@/lib/ai/validators";
import type { ExtractedDocumentData } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  let extractedDocs: ExtractedDocumentData[] = [];
  try {
    const body = (await req.json()) as {
      extractedDocs?: ExtractedDocumentData[];
    };
    extractedDocs = Array.isArray(body.extractedDocs)
      ? body.extractedDocs
      : [];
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
        await runValidationPipeline(extractedDocs, (event) => {
          send(event.type, event);
        });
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
