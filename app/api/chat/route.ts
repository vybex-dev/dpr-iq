import { NextRequest } from "next/server";
import {
  generateDeterministicChatReply,
  type ProjectRAGPayload,
} from "@/lib/ai/chatContext";
import { GROQ_MODEL } from "@/lib/ai/groq";
import { geminiUrl } from "@/lib/ai/config";
import { guard, readJsonLimited } from "@/lib/server/auth";

export const runtime = "nodejs";
export const maxDuration = 60;

interface ChatMessageInput {
  role: "user" | "assistant";
  content: string;
}

interface ChatRequestBody {
  messages?: ChatMessageInput[];
  projectContext?: string;
  fallbackPayload?: ProjectRAGPayload;
}

const GEMINI_STREAM_URL = geminiUrl(true);
const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

function buildSystemPrompt(projectContext: string): string {
  return [
    "You are DPR-IQ Assistant, an expert NHAI (National Highways Authority of India) DPR Reviewer & IRC Standards Specialist.",
    "Answer the user's questions using ONLY the provided Project Context below (extracted document intelligence, chainages, structures, quantities, IRC design parameters, and validation observations).",
    "",
    "STRICT CITATION RULES:",
    "1. Every factual claim, number, chainage, or observation MUST include an inline citation in one of these exact formats:",
    "   - [Doc: <fileName>, p.<pageNumber>]",
    "   - [Obs #<number>: <sourceDoc>, p.<pageNumber>]",
    "   If no page number is present in the context, use p.1 or omit the page part: [Doc: <fileName>].",
    "2. If the user asks about 'observation #N' (e.g. 'Explain observation #3'), look up Observation #N in the VALIDATION OBSERVATIONS list and explain its severity, discrepancy (extracted vs required), IRC code reference, and suggested action.",
    "3. If the requested detail is not present in the project context, state clearly what is missing rather than inventing data.",
    "4. Keep responses concise, structured with markdown bullets and bold key values, suitable for live engineering review.",
    "",
    "=== PROJECT CONTEXT ===",
    projectContext || "No project context loaded.",
  ].join("\n");
}

async function streamFromGemini(
  apiKey: string,
  systemPrompt: string,
  messages: ChatMessageInput[],
  onToken: (text: string) => void
): Promise<boolean> {
  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const res = await fetch(
    `${GEMINI_STREAM_URL}?alt=sse`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 2048,
        },
      }),
    }
  );

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini stream error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let emittedAny = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr || jsonStr === "[DONE]") continue;

      try {
        const parsed = JSON.parse(jsonStr) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const parts = parsed.candidates?.[0]?.content?.parts ?? [];
        for (const p of parts) {
          if (p.text) {
            emittedAny = true;
            onToken(p.text);
          }
        }
      } catch {
        // Ignore partial/malformed SSE chunk
      }
    }
  }

  return emittedAny;
}

async function streamFromGroq(
  apiKey: string,
  systemPrompt: string,
  messages: ChatMessageInput[],
  onToken: (text: string) => void
): Promise<boolean> {
  const groqMessages = [
    { role: "system", content: systemPrompt },
    ...messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  const res = await fetch(GROQ_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: groqMessages,
      temperature: 0.2,
      max_tokens: 2048,
      stream: true,
    }),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Groq stream error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let emittedAny = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr || jsonStr === "[DONE]") continue;

      try {
        const parsed = JSON.parse(jsonStr) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          emittedAny = true;
          onToken(delta);
        }
      } catch {
        // Ignore partial SSE chunk
      }
    }
  }

  return emittedAny;
}

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  const g = await guard(req, "chat", 20, 60_000);
  if (g.response) return g.response;

  const parsed = await readJsonLimited<ChatRequestBody>(req, 2 * 1024 * 1024);
  if (parsed.response) return parsed.response;
  const body = parsed.data;

  // Bound what a caller can push into the model: last 20 well-formed turns, capped length.
  const messages: ChatMessageInput[] = (Array.isArray(body.messages) ? body.messages : [])
    .filter(
      (m): m is ChatMessageInput =>
        !!m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string"
    )
    .slice(-20)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (messages.length === 0) {
    return new Response(JSON.stringify({ error: "messages array is required" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const projectContext = (typeof body.projectContext === "string" ? body.projectContext : "").slice(0, 60000);
  const systemPrompt = buildSystemPrompt(projectContext);
  const lastQuestion = messages[messages.length - 1]?.content ?? "";

  const stream = new ReadableStream({
    async start(controller) {
      const send = (eventName: string, data: unknown) => {
        const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
        controller.enqueue(encoder.encode(payload));
      };

      try {
        let streamed = false;

        // 1. Primary: Gemini 2.0 Flash SSE
        if (process.env.GEMINI_API_KEY) {
          try {
            send("meta", { provider: "gemini" });
            streamed = await streamFromGemini(
              process.env.GEMINI_API_KEY,
              systemPrompt,
              messages,
              (text) => send("token", { text })
            );
          } catch (err) {
            console.warn(
              "Gemini chat stream failed, trying Groq:",
              err instanceof Error ? err.message : err
            );
          }
        }

        // 2. Fallback: Groq SSE
        if (!streamed && process.env.GROQ_API_KEY) {
          try {
            send("meta", { provider: "groq" });
            streamed = await streamFromGroq(
              process.env.GROQ_API_KEY,
              systemPrompt,
              messages,
              (text) => send("token", { text })
            );
          } catch (err) {
            console.warn(
              "Groq chat stream failed, using local RAG fallback:",
              err instanceof Error ? err.message : err
            );
          }
        }

        // 3. Deterministic Local RAG Fallback (never fails live demo)
        if (!streamed) {
          send("meta", { provider: "local" });
          const fallbackText = body.fallbackPayload
            ? generateDeterministicChatReply(lastQuestion, body.fallbackPayload)
            : "No AI provider key is configured and no project context was provided. Please select a project and ensure `GEMINI_API_KEY` or `GROQ_API_KEY` is set.";

          const words = fallbackText.split(/(\s+)/);
          for (let i = 0; i < words.length; i += 3) {
            const chunk = words.slice(i, i + 3).join("");
            send("token", { text: chunk });
            await new Promise((r) => setTimeout(r, 18));
          }
        }

        send("done", { ok: true });
      } catch (err) {
        send("error", {
          error: err instanceof Error ? err.message : "Chat stream failed",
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
