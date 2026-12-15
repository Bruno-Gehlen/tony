/** Todas as chaves do projeto começam com `['project', id]`: o tempo real só invalida por prefixo. */
export const qk = {
  me: ['me'] as const,
  projects: ['projects'] as const,
  project: (id: string) => ['project', id] as const,
  overview: (id: string) => ['project', id, 'overview'] as const,
  curve: (id: string) => ['project', id, 'curve'] as const,
  feed: (id: string) => ['project', id, 'feed'] as const,
  item: (id: string, itemId: string) => ['project', id, 'item', itemId] as const,
  history: (id: string, itemId: string) => ['project', id, 'item', itemId, 'history'] as const,
  planning: (id: string) => ['project', id, 'planning'] as const,
  baseline: (id: string) => ['project', id, 'baseline'] as const,
  photos: (id: string, itemId?: string) =>
    (itemId ? ['project', id, 'photos', itemId] : ['project', id, 'photos']) as readonly string[],
  /** Lista de fotos com filtros: fica sob o prefixo de `qk.photos(id)`, que o tempo real invalida. */
  photoList: <F extends object>(id: string, filters: F) => ['project', id, 'photos', 'list', filters] as const,
  documents: (id: string) => ['project', id, 'documents'] as const,
  reportPeriods: (id: string) => ['project', id, 'report-periods'] as const,
  orgs: ['orgs'] as const,
  users: ['users'] as const,
  stageTemplates: ['stage-templates'] as const,
};
