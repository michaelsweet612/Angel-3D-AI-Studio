export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < len; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0 || !Number.isFinite(denom)) return 0;
  return dot / denom;
}

export interface RankedEmbeddingItem<T> {
  item: T;
  similarity: number;
  matchPercent: number;
}

export function rankBySimilarity<T>(
  queryVector: number[],
  entries: Array<{ item: T; vector: number[] }>
): RankedEmbeddingItem<T>[] {
  return entries
    .map((entry) => {
      const sim = cosineSimilarity(queryVector, entry.vector);
      const clamped = Math.max(-1, Math.min(1, sim));
      // Cosine similarity for text/multimodal embeddings typically spans 0.25..0.95
      const matchPercent = Math.round(Math.max(0, Math.min(100, clamped * 100)));
      return {
        item: entry.item,
        similarity: Number(clamped.toFixed(4)),
        matchPercent,
      };
    })
    .sort((a, b) => b.similarity - a.similarity);
}
