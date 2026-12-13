import { useEffect, useMemo, useState } from 'react';
import { useBlocker, useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { SITUATION_LABEL, type OverviewItem, type OverviewResponse, type Situation } from '@tony/shared';
import { api, type ApiError } from '../../lib/api';
import { asApiError, AutosaveGroup, AutosaveGroupContext, isRetriable, type AutosaveStatus } from '../../lib/autosave';
import { qk } from '../../lib/query-keys';
import { useIsMobile } from '../../lib/use-media';
import { EmptyState } from '../../ui/EmptyState';
import { StaleNotice } from '../../ui/StaleNotice';
import { useProjectContext } from '../projects/ProjectLayout';
import { DeleteZoneDialog, ItemDialog, ZoneDialog } from './StructureDialogs';
import { Button } from '../../ui/Button';
import { ItemDrawer } from './drawer/ItemDrawer';
import { ItemCards } from './ItemCards';
import { ItemsTable } from './ItemsTable';
import styles from './items.module.css';

export type OverviewZone = OverviewResponse['zones'][number];
export interface ZoneGroup {
  zone: OverviewZone;
  items: OverviewItem[];
}

const FILTERS: { value: Situation | 'all'; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'on_track', label: SITUATION_LABEL.on_track },
  { value: 'attention', label: SITUATION_LABEL.attention },
  { value: 'late', label: SITUATION_LABEL.late },
];

/** Minúsculas e sem acento: "Balança" acha com "balanca". */
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function groupByZone(zones: OverviewZone[], items: OverviewItem[], includeEmpty = false): ZoneGroup[] {
  return [...zones]
    .sort((a, b) => a.position - b.position)
    .map((zone) => ({
      zone,
      items: items.filter((i) => i.zoneId === zone.id).sort((a, b) => a.position - b.position),
    }))
    .filter((g) => includeEmpty || g.items.length > 0);
}

const isBusy = (s: AutosaveStatus) => s === 'pending' || s === 'saving' || s === 'error';

export function ItemsTab() {
  const { project, canAdmin } = useProjectContext();
  const projectId = project.id;
  const isMobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const itemId = params.get('item');
  const [search, setSearch] = useState('');
  const [situation, setSituation] = useState<Situation | 'all'>('all');
  const [zoneDialog, setZoneDialog] = useState<{ zone?: OverviewZone } | null>(null);
  const [deleteZone, setDeleteZone] = useState<OverviewZone | null>(null);
  const [newItem, setNewItem] = useState(false);
  // Um grupo novo por item aberto: fechar e trocar de item salvam o que estiver pendente antes.
  const group = useMemo(() => new AutosaveGroup(), [itemId]);
  const navigate = useNavigate();
  /** Saída que falhou com erro que não passa tentando de novo: a gaveta oferece "Descartar e fechar". */
  const [stuck, setStuck] = useState<{ error: ApiError; leave(): void } | null>(null);
  useEffect(() => setStuck(null), [itemId]);

  const q = useQuery({
    queryKey: qk.overview(projectId),
    queryFn: () => api<OverviewResponse>(`/api/projects/${projectId}/overview`),
  });

  const groups = useMemo(() => {
    if (!q.data) return [];
    const term = norm(search.trim());
    const items = q.data.items.filter(
      (i) =>
        (situation === 'all' || i.situation === situation) &&
        (!term || norm(i.tag).includes(term) || norm(i.name).includes(term)),
    );
    // O admin vê também as zonas vazias (para editar e excluir), enquanto não filtra.
    return groupByZone(q.data.zones, items, canAdmin && !term && situation === 'all');
  }, [q.data, search, situation, canAdmin]);

  const setItemParam = (id: string | null) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id) next.set('item', id);
      else next.delete('item');
      return next;
    });

  /** Se o salvamento falhar, a gaveta fica aberta com o erro visível. */
  const leaveCurrent = async (leave: () => void): Promise<void> => {
    try {
      await group.flushAll();
    } catch (e) {
      const error = asApiError(e);
      if (!isRetriable(error)) setStuck({ error, leave });
      return;
    }
    setStuck(null);
    leave();
  };
  const openItem = async (id: string) => {
    if (id === itemId) return;
    if (itemId) await leaveCurrent(() => setItemParam(id));
    else setItemParam(id);
  };
  const closeItem = () => leaveCurrent(() => setItemParam(null));
  /** Item excluído: o que não foi salvo dele é descartado (não há mais onde salvar). */
  const onDeleted = () => {
    group.discardAll();
    setItemParam(null);
  };
  const discardAndLeave = () => {
    const leave = stuck?.leave;
    group.discardAll();
    setStuck(null);
    leave?.();
  };

  // Voltar do navegador, abas e menu lateral também salvam antes de sair da gaveta.
  const blocker = useBlocker(() => !!itemId && isBusy(group.getSnapshot().status));
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    const { location, proceed, reset } = blocker;
    let live = true;
    group.flushAll().then(
      () => {
        if (live) proceed();
      },
      (e: unknown) => {
        if (!live) return;
        reset();
        const error = asApiError(e);
        if (!isRetriable(error)) setStuck({ error, leave: () => void navigate(location) });
      },
    );
    return () => {
      live = false;
    };
    // `blocker` muda a cada render; só o estado importa.
  }, [blocker.state, group]);

  const zoneHandlers = canAdmin ? { onEditZone: (zone: OverviewZone) => setZoneDialog({ zone }), onDeleteZone: setDeleteZone } : {};

  let body;
  if (q.isLoading) body = <p role="status">Carregando…</p>;
  else if (q.error && !q.data) body = <p role="alert">{q.error.message}</p>;
  else if (q.data && q.data.items.length === 0 && groups.length === 0) body = <EmptyState text="Este projeto ainda não tem itens." />;
  else if (groups.length === 0) body = <EmptyState text="Nenhum item encontrado." />;
  else if (isMobile) body = <ItemCards groups={groups} onOpen={openItem} {...zoneHandlers} />;
  else body = <ItemsTable groups={groups} selectedId={itemId} onOpen={openItem} {...zoneHandlers} />;

  return (
    <div>
      <div className={styles.toolbar}>
        <input
          type="search"
          className={styles.search}
          aria-label="Buscar por tag ou nome"
          placeholder="Buscar por tag ou nome"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div role="group" aria-label="Situação" className={styles.segmented}>
          {FILTERS.map((f) => (
            <button key={f.value} type="button" aria-pressed={situation === f.value} onClick={() => setSituation(f.value)}>
              {f.label}
            </button>
          ))}
        </div>
        {canAdmin && (
          <div className={styles.structureBar}>
            <Button variant="ghost" onClick={() => setZoneDialog({})}>
              Nova zona
            </Button>
            <Button disabled={!q.data || q.data.zones.length === 0} onClick={() => setNewItem(true)}>
              Novo item
            </Button>
          </div>
        )}
      </div>
      {q.error && q.data && <StaleNotice />}
      {body}
      {zoneDialog && <ZoneDialog projectId={projectId} {...(zoneDialog.zone ? { zone: zoneDialog.zone } : {})} onClose={() => setZoneDialog(null)} />}
      {deleteZone && <DeleteZoneDialog projectId={projectId} zone={deleteZone} onClose={() => setDeleteZone(null)} />}
      {newItem && q.data && <ItemDialog projectId={projectId} zones={q.data.zones} onClose={() => setNewItem(false)} />}
      {itemId && (
        <AutosaveGroupContext.Provider value={group}>
          <ItemDrawer
            key={itemId}
            projectId={projectId}
            itemId={itemId}
            zones={q.data?.zones ?? []}
            group={group}
            onClose={() => void closeItem()}
            onDeleted={onDeleted}
            stuck={stuck?.error ?? null}
            onDiscard={discardAndLeave}
          />
        </AutosaveGroupContext.Provider>
      )}
    </div>
  );
}
