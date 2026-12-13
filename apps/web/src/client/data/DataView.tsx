import { useQuery } from '@tanstack/react-query';
import type { CurveResponse } from '@tony/shared';
import { api } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { FieldSchedule } from '../charts/FieldSchedule';
import { SCurve } from '../charts/SCurve';
import { StageFunnel } from '../charts/StageFunnel';
import { ZoneGauges } from '../charts/ZoneGauges';
import { useClientProject } from '../use-client-project';
import { DataHeader } from './DataHeader';
import { Kpis } from './Kpis';
import { Milestones } from './Milestones';
import styles from '../client.module.css';

/** Página rolável do modo Dados. As seções abaixo do cronograma de campo chegam nas próximas tarefas. */
export function DataView() {
  const { projectId, overview } = useClientProject();
  const data = overview.data!;
  const curve = useQuery({
    queryKey: qk.curve(projectId),
    queryFn: () => api<CurveResponse>(`/api/projects/${projectId}/curve`),
  });
  return (
    <div className={styles.dataView}>
      <DataHeader project={data.project} />
      <Kpis kpis={data.kpis} />
      <div className={styles.gridCurve}>
        <section className={styles.card} aria-labelledby="curve-title">
          <h2 id="curve-title" className={styles.cardTitle}>Avanço físico acumulado — planejado × realizado</h2>
          <p className={styles.cardSub}>% concluído do projeto inteiro, semana a semana</p>
          {curve.data ? (
            <SCurve points={curve.data.points} today={curve.data.today} contractDelivery={curve.data.contractDelivery} />
          ) : curve.isError ? (
            <p className={styles.empty}>Não foi possível carregar a curva.</p>
          ) : (
            <p className={styles.empty}>Carregando a curva…</p>
          )}
        </section>
        <section className={styles.card} aria-labelledby="ms-title">
          <h2 id="ms-title" className={styles.cardTitle}>Marcos do contrato</h2>
          <p className={styles.cardSub}>datas previstas e realizadas</p>
          <Milestones milestones={data.milestones} />
        </section>
      </div>
      <div className={styles.gridThree}>
        <section className={styles.card} aria-labelledby="zones-title">
          <h2 id="zones-title" className={styles.cardTitle}>Progresso por zona</h2>
          <p className={styles.cardSub}>realizado × planejado, o traço marca o planejado</p>
          <ZoneGauges zones={data.zones} />
        </section>
        <section className={styles.card} aria-labelledby="funnel-title">
          <h2 id="funnel-title" className={styles.cardTitle}>Equipamentos por etapa</h2>
          <p className={styles.cardSub}>toque numa barra para ver os equipamentos</p>
          <StageFunnel stages={data.stageFunnel} items={data.items} />
        </section>
      </div>
      <section className={styles.card} aria-labelledby="field-title">
        <h2 id="field-title" className={styles.cardTitle}>Cronograma de campo</h2>
        <p className={styles.cardSub}>montagem e testes por zona</p>
        <FieldSchedule zones={data.zones} schedule={data.fieldSchedule} />
      </section>
    </div>
  );
}
