import { useClientProject } from '../use-client-project';
import { DataHeader } from './DataHeader';
import { Kpis } from './Kpis';
import styles from '../client.module.css';

/** Página rolável do modo Dados. As seções abaixo dos indicadores chegam nas próximas tarefas. */
export function DataView() {
  const { overview } = useClientProject();
  const data = overview.data!;
  return (
    <div className={styles.dataView}>
      <DataHeader project={data.project} />
      <Kpis kpis={data.kpis} />
    </div>
  );
}
