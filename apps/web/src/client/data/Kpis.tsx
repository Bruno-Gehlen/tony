import { useId, type ReactNode } from 'react';
import { formatBR, type OverviewResponse } from '@tony/shared';
import { fmtDaysLeft, fmtDeviation, fmtPct, fmtPp } from '../../lib/format';
import { Spark } from '../charts/Spark';
import styles from '../client.module.css';

type KpiData = OverviewResponse['kpis'];

function Kpi({ label, hero, children }: { label: string; hero?: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className={hero ? `${styles.kpi} ${styles.kpiHero}` : styles.kpi}>
      <div id={id} className={styles.label}>
        {label}
      </div>
      {children}
    </div>
  );
}

/** Os indicadores do topo (4 quando o projeto não tem obra civil, senão 5) do modo Dados (§6.2 item 2), direto de `overview.kpis`. */
export function Kpis({ kpis }: { kpis: KpiData }) {
  const { progress, delivery, equipment, civil, pendings } = kpis;
  const hasCivil = civil.percent !== null;
  return (
    <section aria-label="Indicadores" className={hasCivil ? styles.kpis : `${styles.kpis} ${styles.kpisFour}`}>
      <Kpi label="Progresso geral" hero>
        <div className={styles.kpiRow}>
          <div>
            <div className={styles.kpiValue}>{fmtPct(progress.percent)}</div>
            <div className={styles.kpiSub}>
              {progress.deltaPp === null ? '—' : `${fmtPp(progress.deltaPp)} vs. planejado`}
            </div>
          </div>
          <Spark values={progress.spark} />
        </div>
      </Kpi>
      <Kpi label="Entrega prevista">
        <div className={styles.kpiValue}>{delivery.forecast ? formatBR(delivery.forecast) : '—'}</div>
        <div className={styles.kpiSub}>
          {delivery.deviationDays === null ? '—' : `${fmtDeviation(delivery.deviationDays)} vs. contrato`}
          <br />
          {fmtDaysLeft(delivery.daysLeft)}
        </div>
      </Kpi>
      <Kpi label="Equipamentos montados">
        <div className={styles.kpiValue}>
          {equipment.assembled} <small>de {equipment.total}</small>
        </div>
        <div className={styles.kpiSub}>{`${equipment.assembling} em montagem · ${equipment.inTransit} fabricados`}</div>
      </Kpi>
      {hasCivil && (
        <Kpi label="Obra civil · galpão">
          <div className={styles.kpiValue}>{fmtPct(civil.percent)}</div>
          {civil.remaining.length > 0 && (
            <ul className={styles.kpiList}>
              {civil.remaining.slice(0, 3).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
        </Kpi>
      )}
      <Kpi label="Pendências do cliente">
        <div className={styles.kpiValue}>{pendings.open}</div>
        <div className={styles.kpiSub}>
          {pendings.dueIn7Days === 1 ? '1 vence em 7 dias' : `${pendings.dueIn7Days} vencem em 7 dias`}
        </div>
      </Kpi>
    </section>
  );
}
