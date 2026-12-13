export interface RealtimeEvent {
  type: 'item' | 'structure' | 'feed' | 'photos' | 'documents' | 'milestones' | 'pendings' | 'project';
  itemId?: string;
  audience: 'all' | 'internal';
}

export interface Bus {
  publish(projectId: string, e: RealtimeEvent): Promise<void>;
  subscribe(projectId: string, fn: (e: RealtimeEvent) => void): () => void;
  close(): Promise<void>;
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
