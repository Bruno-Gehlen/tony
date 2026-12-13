export interface RealtimeEvent {
  type: 'item' | 'structure' | 'feed' | 'photos' | 'documents' | 'milestones' | 'pendings' | 'project';
  itemId?: string;
  audience: 'all' | 'internal';
}

/** Contrato: `publish` é best-effort e não deve rejeitar (use `publishSafe` nas rotas). */
export interface Bus {
  publish(projectId: string, e: RealtimeEvent): Promise<void>;
  subscribe(projectId: string, fn: (e: RealtimeEvent) => void): () => void;
  close(): Promise<void>;
}

/**
 * Publica depois de uma gravação já confirmada. Qualquer falha do bus é registrada e engolida:
 * nunca vira 500 para quem gravou. Lê `app.deps.bus` na hora (o bus pode ser trocado em testes).
 */
export async function publishSafe(
  app: { deps: { bus: Bus }; log: { error(obj: unknown, msg: string): void } },
  projectId: string,
  e: RealtimeEvent,
): Promise<void> {
  try {
    await app.deps.bus.publish(projectId, e);
  } catch (err) {
    app.log.error({ err }, 'falha ao publicar evento de tempo real');
  }
}

export function createLocalBus(): Bus {
  const subs = new Map<string, Set<(e: RealtimeEvent) => void>>();
  return {
    async publish(projectId, e) {
      for (const fn of [...(subs.get(projectId) ?? [])]) fn(e);
    },
    subscribe(projectId, fn) {
      let set = subs.get(projectId);
      if (!set) subs.set(projectId, (set = new Set()));
      set.add(fn);
      return () => {
        set.delete(fn);
        if (set.size === 0) subs.delete(projectId);
      };
    },
    async close() {
      subs.clear();
    },
  };
}
