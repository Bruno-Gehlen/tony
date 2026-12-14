/** O download de um pedaço do app (import dinâmico) falhou: rede, não o navegador. */
export class ChunkLoadError extends Error {
  constructor(cause: unknown) {
    super('Não foi possível baixar uma parte do aplicativo.', { cause });
    this.name = 'ChunkLoadError';
  }
}

/** Para `lazy`: uma falha do import vira `ChunkLoadError`, que a `HoloErrorBoundary` reconhece. */
export function loadChunk<T>(load: () => Promise<T>): () => Promise<T> {
  return () =>
    load().catch((err: unknown) => {
      throw new ChunkLoadError(err);
    });
}
