import { useState } from 'react';
import type { OverviewResponse } from '@tony/shared';
import styles from '../client.module.css';

type Stage = OverviewResponse['stageFunnel'][number];
type Item = OverviewResponse['items'][number];

/** Escala ordinal de etapas (§6.6): da primeira etapa (escura) a Concluído (clara), esticada ao número de barras. */
const STAGE_COLORS = ['#586d03', '#70890b', '#88a714', '#a2c51d', '#bce426', '#d0fd20'];

function stageColor(i: number, total: number): string {
  const last = STAGE_COLORS.length - 1;
  return STAGE_COLORS[total <= 1 ? last : Math.round((i * last) / (total - 1))]!;
}

/** Equipamentos por etapa (§6.2 item 6): cada barra abre a lista dos itens dela. */
export function StageFunnel({ stages, items }: { stages: Stage[]; items: Item[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (stages.length === 0) return <p className={styles.empty}>Nenhum equipamento cadastrado.</p>;
  const byId = new Map(items.map((i) => [i.id, i]));
  const max = Math.max(1, ...stages.map((s) => s.count));
  const names = (s: Stage) => s.itemIds.flatMap((id) => { const it = byId.get(id); return it ? [`${it.tag} · ${it.name}`] : []; });

  return (
    <ul className={styles.funnel}>
      {stages.map((s, i) => {
        const list = names(s);
        const expanded = open === s.label;
        const listId = `funnel-${i}`;
        return (
          <li key={s.label}>
            <button
              type="button"
              className={styles.funnelRow}
              aria-expanded={expanded}
              aria-controls={expanded ? listId : undefined}
              title={list.length ? list.join('\n') : 'Nenhum equipamento'}
              onClick={() => setOpen(expanded ? null : s.label)}
            >
              <span className={styles.funnelLabel}>{s.label}</span>
              <span className={styles.funnelTrack}>
                {s.count > 0 && (
                  <span
                    className={styles.funnelBar}
                    style={{ width: `${(s.count / max) * 85}%`, background: stageColor(i, stages.length) }}
                  />
                )}
                <span className={styles.funnelValue}>
                  <span aria-hidden="true">{s.count}</span>
                  <span className={styles.srOnly}>{`, ${s.count} ${s.count === 1 ? 'equipamento' : 'equipamentos'}`}</span>
                </span>
              </span>
            </button>
            {expanded && (
              <ul id={listId} className={styles.funnelItems}>
                {list.length ? list.map((n) => <li key={n}>{n}</li>) : <li>Nenhum equipamento nesta etapa.</li>}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
