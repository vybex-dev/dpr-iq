export interface ParsedChunk {
  chunkIndex: number;
  pageNumber: number;
  text: string;
  charCount: number;
}

export interface ParsedDocumentResult {
  pageCount: number;
  totalChars: number;
  chunks: ParsedChunk[];
  previewText: string;
}

const MAX_CHUNK_CHARS = 1800;
const CHUNK_OVERLAP = 150;

function splitPageIntoChunks(
  pageNumber: number,
  rawText: string,
  startIndex: number
): ParsedChunk[] {
  const cleaned = rawText
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!cleaned) return [];

  if (cleaned.length <= MAX_CHUNK_CHARS) {
    return [
      {
        chunkIndex: startIndex,
        pageNumber,
        text: cleaned,
        charCount: cleaned.length,
      },
    ];
  }

  const chunks: ParsedChunk[] = [];
  let cursor = 0;
  let idx = startIndex;

  while (cursor < cleaned.length) {
    let end = Math.min(cursor + MAX_CHUNK_CHARS, cleaned.length);
    if (end < cleaned.length) {
      // Try to break on paragraph or sentence boundary
      const lastNewline = cleaned.lastIndexOf("\n", end);
      const lastSpace = cleaned.lastIndexOf(" ", end);
      if (lastNewline > cursor + MAX_CHUNK_CHARS * 0.6) {
        end = lastNewline;
      } else if (lastSpace > cursor + MAX_CHUNK_CHARS * 0.6) {
        end = lastSpace;
      }
    }

    const slice = cleaned.slice(cursor, end).trim();
    if (slice) {
      chunks.push({
        chunkIndex: idx++,
        pageNumber,
        text: slice,
        charCount: slice.length,
      });
    }

    if (end >= cleaned.length) break;
    cursor = Math.max(end - CHUNK_OVERLAP, cursor + 1);
  }

  return chunks;
}

export async function parsePdfBuffer(
  buffer: Buffer
): Promise<ParsedDocumentResult> {
  // Import core parser directly to avoid pdf-parse's index.js test-file self-check
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (
    dataBuffer: Buffer,
    options?: {
      pagerender?: (pageData: {
        getTextContent: () => Promise<{ items: Array<{ str: string; hasEOL?: boolean }> }>;
      }) => Promise<string>;
    }
  ) => Promise<{ numpages: number; text: string }>;

  const pages: string[] = [];

  const data = await pdfParse(buffer, {
    pagerender: async (pageData) => {
      const textContent = await pageData.getTextContent();
      let lastY: number | undefined;
      let pageText = "";
      for (const item of textContent.items as Array<{
        str: string;
        transform?: number[];
      }>) {
        const currentY = item.transform ? item.transform[5] : undefined;
        if (lastY !== undefined && currentY !== undefined && Math.abs(lastY - currentY) > 2) {
          pageText += "\n";
        } else if (pageText && !pageText.endsWith(" ") && !pageText.endsWith("\n")) {
          pageText += " ";
        }
        pageText += item.str;
        lastY = currentY;
      }
      pages.push(pageText);
      return pageText;
    },
  });

  const chunks: ParsedChunk[] = [];
  let chunkIdx = 0;

  if (pages.length > 0) {
    pages.forEach((pageText, i) => {
      const pageChunks = splitPageIntoChunks(i + 1, pageText, chunkIdx);
      chunks.push(...pageChunks);
      chunkIdx += pageChunks.length;
    });
  } else if (data.text?.trim()) {
    const fallbackChunks = splitPageIntoChunks(1, data.text, 0);
    chunks.push(...fallbackChunks);
  }

  const totalChars = chunks.reduce((acc, c) => acc + c.charCount, 0);
  const previewText =
    chunks
      .slice(0, 2)
      .map((c) => c.text)
      .join("\n\n")
      .slice(0, 600) || "(Scanned PDF or no selectable text extracted)";

  return {
    pageCount: data.numpages || pages.length || 1,
    totalChars,
    chunks,
    previewText,
  };
}

export function parsePlainTextBuffer(
  buffer: Buffer,
  fileName: string
): ParsedDocumentResult {
  const text = buffer.toString("utf-8").trim();
  const chunks = splitPageIntoChunks(1, text || `[Empty file: ${fileName}]`, 0);
  const totalChars = chunks.reduce((acc, c) => acc + c.charCount, 0);
  return {
    pageCount: 1,
    totalChars,
    chunks,
    previewText: text.slice(0, 600),
  };
}
