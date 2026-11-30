import { getAuthHeaders } from "@/lib/firebase/authFetch";
import type { RawChunk } from "@/lib/firebase/firestore";

export interface ParseUploadResult {
  pageCount: number;
  totalChars: number;
  chunkCount: number;
  chunks: RawChunk[];
  previewText: string;
}

/**
 * 100% free upload + parse via Next.js API route (no Firebase Storage Blaze plan required).
 * Supports AbortSignal for user cancellation and real-time upload progress (0-100%).
 */
export async function uploadAndParseFile(
  file: File,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<ParseUploadResult> {
  const authHeaders = await getAuthHeaders();
  return new Promise<ParseUploadResult>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Upload cancelled", "AbortError"));
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents/parse");
    for (const [k, v] of Object.entries(authHeaders)) xhr.setRequestHeader(k, v);

    const onAbort = () => {
      xhr.abort();
      reject(new DOMException("Upload cancelled", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.round((event.loaded / event.total) * 100);
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      signal?.removeEventListener("abort", onAbort);
      try {
        const data = JSON.parse(xhr.responseText) as ParseUploadResult & {
          success?: boolean;
          error?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300 && data.success) {
          resolve(data);
        } else {
          reject(new Error(data.error || `Parse failed (HTTP ${xhr.status})`));
        }
      } catch {
        reject(new Error(`Invalid server response (HTTP ${xhr.status})`));
      }
    };

    xhr.onerror = () => {
      signal?.removeEventListener("abort", onAbort);
      reject(new Error("Network error while uploading file"));
    };

    xhr.onabort = () => {
      signal?.removeEventListener("abort", onAbort);
      reject(new DOMException("Upload cancelled", "AbortError"));
    };

    xhr.send(formData);
  });
}

export async function deleteStorageFile(_storagePath?: string): Promise<void> {
  // No-op: files are parsed directly without Firebase Storage
}
