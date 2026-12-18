import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { addDays, daysBetween, formatBR, SITUATION_LABEL, todayInSaoPaulo, type IsoDate, type OverviewResponse } from '@tony/shared';
import { fmtDeviation } from '../../lib/format';
import { buildGantt, type GanttGroup, type GanttRow } from './gantt-model';
import styles from './gantt.module.css';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** Largura de cada mês na régua, em px: a régua rola para o lado quando passa da tela. */
const MONTH_W = 72;

interface Props {
  overview: OverviewResponse;
  /** Clique numa linha de setor: a tela leva à tabela de itens filtrada por ele. */
  onZone?: (zoneId: string) => void;
  today?: IsoDate;
}

const pctText = (p: number | null) => (p === null ? '—' : `${Math.round(p)}%`);
const dateText = (d: IsoDate | null) => (d ? formatBR(d) : '—');

/** Meses da régua: do mês de `start` ao de `end`. */
function monthsOf(start: IsoDate, end: IsoDate): { first: IsoDate; label: string }[] {
  const out: { first: IsoDate; label: string }[] = [];
  let y = Number(start.slice(0, 4));
  let m = Number(start.slice(5, 7)) - 1;
  for (;;) {
    const first = `${y}-${String(m + 1).padStart(2, '0')}-01`;
    if (first > end) break;
    out.push({ first, label: m === 0 || out.length === 0 ? `${MONTHS[m]}/${String(y).slice(2)}` : MONTHS[m]! });
    m += 1;
    if (m === 12) {
      m = 0;
      y += 1;
    }
  }
  return out;
}

/** Cronograma do projeto (modo Dados): etapas com os setores dentro, barras sobre os meses e os marcos do contrato. */
export function ProjectGantt({ overview, onZone, today = todayInSaoPaulo() }: Props) {
  const gantt = useMemo(
    () => buildGantt(overview.items, overview.zones, overview.milestones, today),
    [overview.items, overview.zones, overview.milestones, today],
  );
  // Abertas no início: as etapas em andamento (ou, se nenhuma, a primeira ainda não concluída).
  const [open, setOpen] = useState<ReadonlySet<string>>(() => {
    const running = gantt.groups.filter((g) => g.percent !== null && g.percent > 0 && g.percent < 100);
    const first = gantt.groups.find((g) => (g.percent ?? 0) < 100);
    return new Set((running.length ? running : first ? [first] : []).map((g) => g.key));
  });

  const scroller = useRef<HTMLDivElement>(null);
  const range = gantt.range;
  // Abre com "hoje" à vista: a régua rola até um mês antes de hoje.
  useLayoutEffect(() => {
    const el = scroller.current;
    const head = el?.querySelector<HTMLElement>('[data-today]');
    if (!el || !head) return;
    // `head` fica dentro da régua, que começa logo depois das colunas fixas.
    el.scrollLeft = Math.max(0, head.offsetLeft - MONTH_W);
  }, [range?.start, range?.end]);
  if (!range || gantt.groups.length + gantt.milestones.length === 0) {
    return <p className={styles.empty}>O cronograma aparece quando as etapas dos itens forem planejadas.</p>;
  }
  const totalDays = daysBetween(range.start, range.end) + 1;
  const x = (d: IsoDate) => (daysBetween(range.start, d) / totalDays) * 100;
  const months = monthsOf(range.start, range.end);
  const trackWidth = months.length * MONTH_W;
  // Linhas verticais de cada mês, desenhadas como fundo de cada faixa.
  const grid = `linear-gradient(90deg, ${months
    .slice(1)
    .map((mo) => `transparent calc(${x(mo.first)}% - 1px), var(--gantt-grid) calc(${x(mo.first)}% - 1px), var(--gantt-grid) ${x(mo.first)}%, transparent ${x(mo.first)}%`)
    .join(', ')})`;
  const todayIn = today >= range.start && today <= range.end;
  const todayX = x(today) + 50 / totalDays;

  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const bar = (r: GanttRow, group: boolean) => {
    if (!r.start || !r.end) return null;
    const left = x(r.start);
    const width = x(addDays(r.end, 1)) - left;
    const filled = width * Math.min(100, Math.max(0, r.percent ?? 0)) / 100;
    const over = r.forecastEnd && r.forecastEnd > r.end ? x(addDays(r.forecastEnd, 1)) - x(addDays(r.end, 1)) : 0;
    return (
      <>
        <span className={group ? styles.plannedGroup : styles.planned} style={{ left: `${left}%`, width: `${width}%` }} />
        {filled > 0 && <span className={styles.done} style={{ left: `${left}%`, width: `${filled}%` }} />}
        {over > 0 && <span className={styles.over} style={{ left: `${left + width}%`, width: `${over}%` }} />}
      </>
    );
  };

  const track = (children: ReactNode) => (
    <td className={styles.trackCell}>
      <div className={styles.track} style={{ width: trackWidth, backgroundImage: grid }}>
        {children}
        {todayIn && <span className={styles.today} style={{ left: `${todayX}%` }} aria-hidden />}
      </div>
    </td>
  );

  const situation = (r: GanttRow) =>
    r.situation && r.situation !== 'on_track' ? (
      <span className={r.situation === 'late' ? styles.late : styles.attention}>
        {r.situation === 'late' ? '▲' : '!'} {SITUATION_LABEL[r.situation]} {fmtDeviation(r.deviationDays)}
      </span>
    ) : null;

  const groupRows = (g: GanttGroup) => {
    const expanded = open.has(g.key);
    return [
      <tr key={g.key} className={styles.groupRow}>
        <th scope="row" className={styles.nameCell}>
          <button type="button" className={styles.toggle} aria-expanded={expanded} onClick={() => toggle(g.key)}>
            <span aria-hidden>{expanded ? '▾' : '▸'}</span> {g.label}
          </button>
          <span className={styles.count}>{g.count} {g.count === 1 ? 'item' : 'itens'}</span>
          {situation(g)}
        </th>
        <td className={styles.num}>{pctText(g.percent)}</td>
        <td className={styles.date}>{dateText(g.start)}</td>
        <td className={styles.date}>{dateText(g.forecastEnd && g.forecastEnd > (g.end ?? '') ? g.forecastEnd : g.end)}</td>
        {track(bar(g, true))}
      </tr>,
      ...(expanded
        ? g.rows.map((r) => (
            <tr key={r.key} className={styles.zoneRow}>
              <th scope="row" className={styles.nameCell}>
                {onZone && r.zoneId ? (
                  <button type="button" className={styles.zoneLink} onClick={() => onZone(r.zoneId!)} title="Ver os itens deste setor">
                    {r.label}
                  </button>
                ) : (
                  <span className={styles.zoneLabel}>{r.label}</span>
                )}
                {situation(r)}
              </th>
              <td className={styles.num}>{pctText(r.percent)}</td>
              <td className={styles.date}>{dateText(r.start)}</td>
              <td className={styles.date}>{dateText(r.forecastEnd && r.forecastEnd > (r.end ?? '') ? r.forecastEnd : r.end)}</td>
              {track(bar(r, false))}
            </tr>
          ))
        : []),
    ];
  };

  return (
    <div>
      <ul className={styles.legend} aria-label="Legenda">
        <li><span className={styles.swDone} /> Executado</li>
        <li><span className={styles.swPlanned} /> Planejado (a fazer)</li>
        <li><span className={styles.swOver} /> Além do prazo</li>
        <li><span className={styles.swToday} /> Hoje</li>
        <li><span className={styles.swMilestone}>◆</span> Marco do contrato</li>
      </ul>
      <div ref={scroller} className={styles.scroller} tabIndex={0} role="region" aria-label="Cronograma do projeto (role para o lado)">
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={styles.nameCell}>Atividade</th>
              <th scope="col" className={styles.num}>
                <span className={styles.wide}>Progresso</span>
                <span className={styles.narrow} aria-hidden>%</span>
              </th>
              <th scope="col" className={styles.date}>Início</th>
              <th scope="col" className={styles.date}>Término</th>
              <th scope="col" className={styles.trackCell}>
                <div className={styles.months} style={{ width: trackWidth }}>
                  {months.map((mo) => (
                    <span key={mo.first} style={{ left: `${x(mo.first)}%`, width: `${(MONTH_W / trackWidth) * 100}%` }}>
                      {mo.label}
                    </span>
                  ))}
                  {todayIn && (
                    <span className={styles.todayLabel} style={{ left: `${todayX}%` }} data-today>
                      Hoje
                    </span>
                  )}
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {gantt.groups.flatMap(groupRows)}
            {gantt.milestones.length > 0 && (
              <tr className={styles.groupRow}>
                <th scope="row" className={styles.nameCell}>
                  <span className={styles.groupTitle}>Marcos do contrato</span>
                </th>
                <td className={styles.num} />
                <td className={styles.date} />
                <td className={styles.date} />
                {track(null)}
              </tr>
            )}
            {gantt.milestones.map((m) => (
              <tr key={m.key} className={styles.zoneRow}>
                <th scope="row" className={styles.nameCell}>
                  <span className={styles.zoneLabel}>{m.label}</span>
                  {m.atRisk && <span className={styles.attention}>! Em risco</span>}
                </th>
                <td className={styles.num}>{m.done ? '✓' : ''}</td>
                <td className={styles.date} />
                <td className={styles.date}>
                  {dateText(m.date)}
                  <span className={styles.dateKind}>{m.done ? 'realizado' : 'previsto'}</span>
                </td>
                {track(
                  m.date < range.start ? (
                    // Antes da régua: seta na borda esquerda, com a data na dica.
                    <span className={styles.milestoneBefore} title={`${m.label}: ${dateText(m.date)}`}>
                      ◀ {dateText(m.date)}
                    </span>
                  ) : (
                    <span
                      className={m.done ? styles.milestoneDone : m.atRisk ? styles.milestoneRisk : styles.milestone}
                      style={{ left: `${x(m.date) + 50 / totalDays}%` }}
                      title={`${m.label}: ${dateText(m.date)}`}
                    >
                      ◆
                    </span>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
