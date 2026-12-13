import { useState } from 'react';
import type { IsoDate, ZoneOut } from '@tony/shared';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Field, SelectField } from '../../ui/Field';
import ui from '../../ui/ui.module.css';
import { fillZone, type Draft } from './planning-model';
import styles from './planning.module.css';

interface Props {
  draft: Draft;
  zones: ZoneOut[];
  onApply(next: Draft): void;
  onClose(): void;
}

/** Etapas existentes na zona, sem repetir (posição + nome): equipamento e civil podem ter nomes diferentes. */
function stageOptions(draft: Draft, zoneCode: string) {
  const seen = new Map<string, { position: number; name: string }>();
  for (const i of draft.items) {
    if (i.zoneCode !== zoneCode) continue;
    for (const s of i.stages) seen.set(`${s.position}|${s.name}`, { position: s.position, name: s.name });
  }
  return [...seen.entries()].sort((a, b) => a[1].position - b[1].position);
}

export function ZoneFillDialog({ draft, zones, onApply, onClose }: Props) {
  const codes = [...new Set(draft.items.map((i) => i.zoneCode))];
  const zoneName = new Map(zones.map((z) => [z.code, z.name]));
  const [zone, setZone] = useState(codes[0] ?? '');
  const [stage, setStage] = useState<string | null>(null);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [mode, setMode] = useState<'same' | 'sequence'>('same');
  const [error, setError] = useState<string | null>(null);

  const options = stageOptions(draft, zone);
  const chosen = stage && options.some(([k]) => k === stage) ? stage : (options[0]?.[0] ?? '');

  function apply() {
    if (!start || !end) return setError('Informe o início e o fim da janela.');
    if (start > end) return setError('O início é depois do fim.');
    const [pos, ...rest] = chosen.split('|');
    const position = Number(pos);
    const name = rest.join('|');
    // Só os itens da zona cuja etapa naquela posição tem esse nome.
    const scope: Draft = {
      ...draft,
      items: draft.items.filter((i) => i.stages.some((s) => s.position === position && s.name === name)),
    };
    const result = fillZone(scope, zone, position, start as IsoDate, end as IsoDate, mode);
    if ('error' in result) return setError(result.error);
    const byId = new Map(result.items.map((i) => [i.itemId, i]));
    onApply({ ...draft, items: draft.items.map((i) => byId.get(i.itemId) ?? i) });
  }

  return (
    <Dialog title="Preencher por zona" onClose={onClose}>
      <SelectField label="Zona" value={zone} onChange={(e) => setZone(e.target.value)}>
        {codes.map((c) => (
          <option key={c} value={c}>
            {zoneName.get(c) ? `${c} · ${zoneName.get(c)}` : c}
          </option>
        ))}
      </SelectField>
      <SelectField label="Etapa" value={chosen} onChange={(e) => setStage(e.target.value)}>
        {options.map(([key, o]) => (
          <option key={key} value={key}>
            {o.name}
          </option>
        ))}
      </SelectField>
      <Field label="Início" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
      <Field label="Fim" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
      <div className={styles.radios} role="radiogroup" aria-label="Como preencher">
        <label>
          <input type="radio" name="fill-mode" checked={mode === 'same'} onChange={() => setMode('same')} />
          Todos os itens com a mesma janela
        </label>
        <label>
          <input type="radio" name="fill-mode" checked={mode === 'sequence'} onChange={() => setMode('sequence')} />
          Em sequência, um item após o outro
        </label>
      </div>
      {error && <p role="alert" className={ui.error}>{error}</p>}
      <div className={ui.actions}>
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button onClick={apply}>Aplicar</Button>
      </div>
    </Dialog>
  );
}
