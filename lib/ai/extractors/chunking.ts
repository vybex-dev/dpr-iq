export interface InputChunk {
  pageNumber: number;
  text: string;
  chunkIndex: number;
}

export function batchChunksByCharLimit(
  chunks: InputChunk[],
  maxChars = 22000
): InputChunk[][] {
  if (chunks.length === 0) return [];
  const batches: InputChunk[][] = [];
  let current: InputChunk[] = [];
  let currentChars = 0;

  for (const chunk of chunks) {
    const chunkLen = chunk.text.length + 32;
    if (current.length > 0 && currentChars + chunkLen > maxChars) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(chunk);
    currentChars += chunkLen;
  }

  if (current.length > 0) batches.push(current);
  return batches;
}

export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let nextIndex = 0;

  async function runNext(): Promise<void> {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      try {
        const value = await worker(items[idx], idx);
        results[idx] = { status: "fulfilled", value };
      } catch (reason) {
        results[idx] = { status: "rejected", reason };
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    () => runNext()
  );
  await Promise.all(workers);
  return results;
}

