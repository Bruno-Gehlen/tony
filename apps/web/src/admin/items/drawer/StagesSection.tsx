import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { formatBR, type OverviewStage, type StagePatch, type StagePatchResponse } from '@tony/shared';
import type { z } from 'zod';
import { api } from '../../../lib/api';
import { useAutosave } from '../../../lib/autosave';
import { fmtPct } from '../../../lib/format';
import { qk } from '../../../lib/query-keys';
import { Badge } from '../../../ui/Badge';
import type { OnSaved } from './ItemDrawer';
import styles from './drawer.module.css';

type StageResult = z.infer<typeof StagePatchResponse>;
type ItemSummary = StageResult['item'];

interface Props {
  projectId: string;
  itemId: string;
  stages: OverviewStage[];
  /** `dataUpdatedAt` da consulta do item: marca a chegada de dado novo do servidor. */
  syncedAt: number;
  onSaved: OnSaved;
  onItem(item: ItemSummary): void;
}

export function StagesSection({ projectId, itemId, stages, syncedAt, onSaved, onItem }: Props) {
  const sorted = [...stages].sort((a, b) => a.position - b.position);
  const plannedEnd = sorted.at(-1)?.plannedEnd ?? null;
  return (
    <section className={styles.section} aria-labelledby="gaveta-etapas">
      <h3 id="gaveta-etapas" className={styles.label}>
        Etapas
      </h3>
      {sorted.map((s) => (
        <StageRow key={s.id} projectId={projectId} itemId={itemId} stage={s} syncedAt={syncedAt} onSaved={onSaved} onItem={onItem} />
      ))}
      {plannedEnd && <p className={styles.hint}>{`Planejado: ${formatBR(plannedEnd)}`}</p>}
    </section>
  );
}

const isValidPercent = (n: number) => Number.isInteger(n) && n >= 0 && n <= 100;

function StageRow({ projectId, itemId, stage, syncedAt, onSaved, onItem }: Omit<Props, 'stages'> & { stage: OverviewStage }) {
  const qc = useQueryClient();
  // Só os campos mexidos vão no PATCH; saem daqui quando o servidor confirma aquele valor.
  const dirty = useRef<StagePatch>({});
  const auto = useAutosave(
    async (patch: StagePatch) => {
      const res = await api<StageResult>(`/api/stages/${stage.id}`, { method: 'PATCH', body: patch });
      for (const k of Object.keys(patch) as (keyof StagePatch)[]) {
        if (dirty.current[k] === patch[k]) delete dirty.current[k];
      }
      onItem(res.item);
      // Também o item: cancela uma atualização em andamento com o valor de antes e evita reabrir com % velho.
      void qc.invalidateQueries({ queryKey: qk.item(projectId, itemId) });
      void qc.invalidateQueries({ queryKey: qk.overview(projectId) });
      return res;
    },
    { onSaved },
  );

  const [percent, setPercent] = useState(stage.percent);
  const [text, setText] = useState(String(stage.percent));
  const [date, setDate] = useState(stage.forecastEnd ?? '');

  // Eco do tempo real: com edição pendente, salvando ou não salva, a linha mantém o que está na tela.
  const busy = auto.status === 'pending' || auto.status === 'saving' || auto.status === 'error';
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => {
    if (busyRef.current) return;
    setPercent(stage.percent);
    setText(String(stage.percent));
    setDate(stage.forecastEnd ?? '');
  }, [syncedAt, stage.percent, stage.forecastEnd]);

  const changePercent = (n: number) => {
    setPercent(n);
    dirty.current.percent = n;
    auto.schedule({ ...dirty.current });
  };

  const textValid = text !== '' && isValidPercent(Number(text));
  const fieldErrors = auto.status === 'error' && auto.error?.fields ? Object.values(auto.error.fields) : [];
  const label = `Progresso de ${stage.name}`;

  return (
    <div className={styles.stage}>
      <div className={styles.stageHead}>
        <strong>{stage.name}</strong>
        <span className={styles.hint}>{`peso ${fmtPct(stage.weight)}`}</span>
        {percent === 100 && <Badge tone="ok">concluída</Badge>}
      </div>
      <div className={styles.stageControls}>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          aria-label={label}
          value={percent}
          onChange={(e) => {
            const n = Number(e.target.value);
            setText(String(n));
            changePercent(n);
          }}
        />
        <input
          type="number"
          min={0}
          max={100}
          step={1}
          inputMode="numeric"
          className={styles.number}
          aria-label={`${label} (número)`}
          aria-invalid={textValid ? undefined : true}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value);
            if (e.target.value !== '' && isValidPercent(n)) changePercent(n);
          }}
          onBlur={() => setText(String(percent))}
        />
        <input
          type="date"
          className={styles.date}
          aria-label={`Previsão de término · ${stage.name}`}
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            dirty.current.forecastEnd = e.target.value || null;
            auto.saveNow({ ...dirty.current });
          }}
        />
      </div>
      {fieldErrors.map((m) => (
        <p key={m} className={styles.error}>
          {m}
        </p>
      ))}
    </div>
  );
}
