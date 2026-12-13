import { formatBR, type IsoDate, type PlanningItem, type ZoneOut } from '@tony/shared';
import { groupBlocks } from './planning-model';
import styles from './planning.module.css';

interface Props {
  items: PlanningItem[];
  zones: ZoneOut[];
  readOnly: boolean;
  problemIds: ReadonlySet<string>;
  onChange(itemId: string, update: (item: PlanningItem) => PlanningItem): void;
}

const num = (v: string): number => Math.max(0, Number(v) || 0);

export function PlanningGrid({ items, zones, readOnly, problemIds, onChange }: Props) {
  const zoneName = new Map(zones.map((z) => [z.code, z.name]));
  const blocks = groupBlocks(items);

  return (
    <>
      {blocks.map((block, b) => {
        const zoneCodes = [...new Set(block.items.map((i) => i.zoneCode))];
        return (
          <section key={block.signature} className={styles.block} aria-label={`Bloco ${b + 1}: ${block.stageNames.join(', ')}`}>
            <div className={styles.scroll}>
              <table className={styles.grid}>
                <thead>
                  <tr>
                    <th rowSpan={2} className={styles.sticky} scope="col">
                      Item
                    </th>
                    <th rowSpan={2} scope="col">
                      Peso no projeto
                    </th>
                    {block.stageNames.map((name, p) => (
                      <th key={p} colSpan={3} scope="colgroup" className={styles.stageHead}>
                        {name}
                      </th>
                    ))}
                  </tr>
                  <tr>
                    {block.stageNames.map((_, p) => (
                      <HeadTriple key={p} />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {zoneCodes.map((code) => (
                    <ZoneRows
                      key={code}
                      label={zoneName.get(code) ? `${code} · ${zoneName.get(code)}` : code}
                      span={2 + block.stageNames.length * 3}
                      items={block.items.filter((i) => i.zoneCode === code)}
                      readOnly={readOnly}
                      problemIds={problemIds}
                      onChange={onChange}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </>
  );
}

function HeadTriple() {
  return (
    <>
      <th scope="col" className={styles.stageStart}>
        Peso
      </th>
      <th scope="col">Início</th>
      <th scope="col">Fim</th>
    </>
  );
}

function ZoneRows({
  label,
  span,
  items,
  readOnly,
  problemIds,
  onChange,
}: { label: string; span: number; items: PlanningItem[] } & Pick<Props, 'readOnly' | 'problemIds' | 'onChange'>) {
  return (
    <>
      <tr className={styles.zoneRow}>
        <th colSpan={span} scope="colgroup">
          {label}
        </th>
      </tr>
      {items.map((item) => {
        const bad = problemIds.has(item.itemId);
        const stages = [...item.stages].sort((a, b) => a.position - b.position);
        return (
          <tr key={item.itemId} className={bad ? styles.bad : undefined}>
            <th scope="row" className={styles.sticky}>
              <span className={styles.tag}>{item.tag}</span>
              <span className={styles.itemName}>{item.name}</span>
            </th>
            <td>
              {readOnly ? (
                <span className={styles.readonly}>{item.weight}</span>
              ) : (
                <input
                  className={styles.cell}
                  type="number"
                  min={0}
                  step="any"
                  aria-label={`${item.tag} · peso no projeto`}
                  value={item.weight}
                  onChange={(e) => onChange(item.itemId, (i) => ({ ...i, weight: num(e.target.value) }))}
                />
              )}
            </td>
            {stages.map((st) => {
              const patch = (p: Partial<typeof st>) =>
                onChange(item.itemId, (i) => ({
                  ...i,
                  stages: i.stages.map((s) => (s.stageId === st.stageId ? { ...s, ...p } : s)),
                }));
              const date = (v: IsoDate | null) => (v ? formatBR(v) : '—');
              return readOnly ? (
                <ReadCells key={st.stageId} weight={st.weight} start={date(st.plannedStart)} end={date(st.plannedEnd)} />
              ) : (
                <EditCells
                  key={st.stageId}
                  prefix={`${item.tag} · ${st.name}`}
                  bad={bad}
                  weight={st.weight}
                  start={st.plannedStart}
                  end={st.plannedEnd}
                  onWeight={(w) => patch({ weight: Math.round(w) })}
                  onStart={(v) => patch({ plannedStart: v })}
                  onEnd={(v) => patch({ plannedEnd: v })}
                />
              );
            })}
          </tr>
        );
      })}
    </>
  );
}

function ReadCells({ weight, start, end }: { weight: number; start: string; end: string }) {
  return (
    <>
      <td className={`${styles.stageStart} ${styles.readonly}`}>{weight}</td>
      <td className={styles.readonly}>{start}</td>
      <td className={styles.readonly}>{end}</td>
    </>
  );
}

function EditCells(p: {
  prefix: string;
  bad: boolean;
  weight: number;
  start: IsoDate | null;
  end: IsoDate | null;
  onWeight(w: number): void;
  onStart(v: IsoDate | null): void;
  onEnd(v: IsoDate | null): void;
}) {
  const invalid = p.bad ? true : undefined;
  return (
    <>
      <td className={styles.stageStart}>
        <input
          className={styles.cell}
          type="number"
          min={0}
          step={1}
          aria-label={`${p.prefix} · peso`}
          aria-invalid={invalid}
          value={p.weight}
          onChange={(e) => p.onWeight(num(e.target.value))}
        />
      </td>
      <td>
        <input
          className={styles.cell}
          type="date"
          aria-label={`${p.prefix} · início`}
          aria-invalid={invalid}
          value={p.start ?? ''}
          onChange={(e) => p.onStart(e.target.value || null)}
        />
      </td>
      <td>
        <input
          className={styles.cell}
          type="date"
          aria-label={`${p.prefix} · fim`}
          aria-invalid={invalid}
          value={p.end ?? ''}
          onChange={(e) => p.onEnd(e.target.value || null)}
        />
      </td>
    </>
  );
}
