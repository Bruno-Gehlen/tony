import { useEffect, useMemo, useRef, useState } from 'react';
import { formatBR, SITUATION_LABEL, type OverviewItem, type OverviewResponse, type Situation } from '@tony/shared';
import { fmtRelative } from '../../lib/format';
import { useIsMobile } from '../../lib/use-media';
import { ItemCards } from './ItemCards';
import { MiniBar, SituationCell, StageDots } from './item-cells';
import styles from '../client.module.css';

type Zone = OverviewResponse['zones'][number];

export interface ItemsTableProps {
  items: OverviewItem[];
  zones: Zone[];
  /** Tag da linha destacada (vinda de `?item=`): fica marcada, é centralizada e recebe o foco. */
  highlightTag: string | null;
  /** Com holograma, cada linha tem "◈ Ver"; sem ele, o botão some. */
  hologramAvailable: boolean;
  /** Clique na linha (ou em "◈ Ver"). */
  onOpen(item: OverviewItem): void;
  /** Tags de itens sem peça no modelo 3D: sem "◈ Ver", com a nota "sem peça no modelo 3D". */
  withoutNode?: ReadonlySet<string>;
  /** Filtro de zona controlado de fora (o cronograma escolhe o setor); sem ele, a tabela guarda o próprio. */
  zoneFilter?: string;
  onZoneFilterChange?(zoneId: string): void;
}

const NO_TAGS: ReadonlySet<string> = new Set();

type SortKey = 'item' | 'zone' | 'progress' | 'end' | 'situation';
type SituationFilter = 'all' | Situation;

const SITUATION_FILTERS: [SituationFilter, string][] = [
  ['all', 'Todas'],
  ['on_track', SITUATION_LABEL.on_track],
  ['attention', SITUATION_LABEL.attention],
  ['late', SITUATION_LABEL.late],
];
const SITUATION_RANK: Record<Situation, number> = { on_track: 0, attention: 1, late: 2 };

/** Busca sem diferenciar maiúsculas nem acentos. */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** Compara com `null` sempre no fim, qualquer que seja a direção. */
function cmpNullable<T extends string | number>(a: T | null, b: T | null, dir: number): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (a < b ? -1 : a > b ? 1 : 0) * dir;
}

/** Tabela de todos os itens (§6.2 item 8): busca, filtros e ordenação; no celular, cartões. */
export function ItemsTable({
  items,
  zones,
  highlightTag,
  hologramAvailable,
  onOpen,
  withoutNode = NO_TAGS,
  zoneFilter,
  onZoneFilterChange,
}: ItemsTableProps) {
  const isMobile = useIsMobile();
  const [query, setQuery] = useState('');
  const [ownZoneId, setOwnZoneId] = useState('');
  const zoneId = zoneFilter ?? ownZoneId;
  const setZoneId = onZoneFilterChange ?? setOwnZoneId;
  const [situation, setSituation] = useState<SituationFilter>('all');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'zone', dir: 1 });
  const hostRef = useRef<HTMLDivElement>(null);

  const sortedZones = useMemo(() => [...zones].sort((a, b) => a.position - b.position), [zones]);
  const zoneById = useMemo(() => new Map(zones.map((z) => [z.id, z])), [zones]);

  const rows = useMemo(() => {
    const q = normalize(query);
    const zoneOrder = (i: OverviewItem) => zoneById.get(i.zoneId)?.position ?? Number.MAX_SAFE_INTEGER;
    const byZone = (a: OverviewItem, b: OverviewItem) =>
      zoneOrder(a) - zoneOrder(b) || a.position - b.position || a.tag.localeCompare(b.tag, 'pt-BR');
    const filtered = items.filter(
      (i) =>
        (!q || normalize(`${i.tag} ${i.name}`).includes(q)) &&
        (!zoneId || i.zoneId === zoneId) &&
        (situation === 'all' || i.situation === situation),
    );
    const { key, dir } = sort;
    const cmp = (a: OverviewItem, b: OverviewItem): number => {
      switch (key) {
        case 'item':
          return a.name.localeCompare(b.name, 'pt-BR') * dir;
        case 'zone':
          return byZone(a, b) * dir;
        case 'progress':
          return cmpNullable(a.percent, b.percent, dir);
        case 'end':
          return cmpNullable(a.forecastEnd, b.forecastEnd, dir);
        case 'situation':
          return (
            cmpNullable(a.situation && SITUATION_RANK[a.situation], b.situation && SITUATION_RANK[b.situation], dir) ||
            cmpNullable(a.deviationDays, b.deviationDays, dir)
          );
      }
    };
    return filtered.sort((a, b) => cmp(a, b) || byZone(a, b));
  }, [items, zoneById, query, zoneId, situation, sort]);

  // Chegando de "Ver nos dados →": centraliza a linha e dá foco a ela (só quando a tag muda).
  useEffect(() => {
    if (!highlightTag) return;
    const el = hostRef.current?.querySelector<HTMLElement>(`[data-tag="${CSS.escape(highlightTag)}"]`);
    if (!el) return;
    el.scrollIntoView?.({ block: 'center' });
    el.focus({ preventScroll: true });
  }, [highlightTag]);

  const onSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));

  const now = new Date();
  const header = (key: SortKey, label: string, className?: string) => (
    <th
      className={className}
      aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
    >
      <button type="button" className={styles.sortButton} onClick={() => onSort(key)}>
        {label}
        {sort.key === key && <span aria-hidden="true">{sort.dir === 1 ? ' ↑' : ' ↓'}</span>}
      </button>
    </th>
  );

  return (
    <div ref={hostRef}>
      <div className={styles.toolbar}>
        <input
          type="search"
          className={styles.search}
          aria-label="Buscar item ou tag"
          placeholder="Buscar item ou tag…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select className={styles.select} aria-label="Zona" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
          <option value="">Todas as zonas</option>
          {sortedZones.map((z) => (
            <option key={z.id} value={z.id}>{`${z.code} · ${z.name}`}</option>
          ))}
        </select>
        <div role="group" aria-label="Situação" className={styles.chips}>
          {SITUATION_FILTERS.map(([k, label]) => (
            <button key={k} type="button" className={styles.chip} aria-pressed={situation === k} onClick={() => setSituation(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {isMobile ? (
        <ItemCards items={rows} zones={zoneById} highlightTag={highlightTag} onOpen={onOpen} withoutNode={withoutNode} />
      ) : (
        <div className={styles.tableScroll}>
          <table className={`${styles.table} ${styles.itemsTable}`} aria-label="Itens da usina">
            <thead>
              <tr>
                <th>Tag</th>
                {header('item', 'Item')}
                {header('zone', 'Zona')}
                <th>Etapa atual</th>
                {header('progress', 'Progresso', styles.num)}
                {header('end', 'Término previsto', styles.num)}
                {header('situation', 'Situação')}
                <th className={styles.num}>Atualizado</th>
                {hologramAvailable && <th aria-label="Ações" />}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={hologramAvailable ? 9 : 8} className={styles.empty}>
                    Nenhum item com esses filtros.
                  </td>
                </tr>
              )}
              {rows.map((item) => {
                const zone = zoneById.get(item.zoneId);
                const highlighted = item.tag === highlightTag;
                return (
                  <tr
                    key={item.id}
                    data-tag={item.tag}
                    className={highlighted ? `${styles.itemRow} ${styles.rowHighlight}` : styles.itemRow}
                    aria-current={highlighted || undefined}
                    tabIndex={0}
                    onClick={() => onOpen(item)}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
                      e.preventDefault();
                      onOpen(item);
                    }}
                  >
                    <td className={styles.tagCell}>{item.tag}</td>
                    <td>{item.name}</td>
                    <td className={styles.mutedCell}>{zone?.name ?? '—'}</td>
                    <td>
                      <StageDots item={item} />
                    </td>
                    <td className={styles.num}>
                      <MiniBar percent={item.percent} />
                    </td>
                    <td className={styles.num}>{item.forecastEnd ? formatBR(item.forecastEnd) : '—'}</td>
                    <td>
                      <SituationCell item={item} />
                    </td>
                    <td className={`${styles.num} ${styles.mutedCell}`}>{item.updatedAt ? fmtRelative(item.updatedAt, now) : '—'}</td>
                    {hologramAvailable && (
                      <td>
                        {withoutNode.has(item.tag) ? (
                          <span className={styles.noNode}>sem peça no modelo 3D</span>
                        ) : (
                          <button
                            type="button"
                            className={styles.goButton}
                            aria-label={`Ver ${item.tag} no holograma`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpen(item);
                            }}
                          >
                            <span aria-hidden="true">◈ Ver</span>
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
