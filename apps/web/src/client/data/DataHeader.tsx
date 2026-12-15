import { formatBR, todayInSaoPaulo, type OverviewResponse } from '@tony/shared';
import { fmtRelative } from '../../lib/format';
import { ReportButton } from '../../report/ReportButton';
import styles from '../client.module.css';

/** Topo do modo Dados: cliente · código, nome, situação do dia e a planilha. */
export function DataHeader({ project }: { project: OverviewResponse['project'] }) {
  const now = new Date();
  const updated = project.lastUpdateAt
    ? `última atualização ${fmtRelative(project.lastUpdateAt, now)}`
    : 'sem atualizações ainda';
  return (
    <header className={styles.dataHeader}>
      <div>
        <div className={styles.label}>{`${project.city}/${project.state} · Projeto ${project.code}`}</div>
        <h1 className={styles.dataTitle}>{project.name}</h1>
        <p className={styles.muted}>{`Situação em ${formatBR(todayInSaoPaulo(now))} · ${updated}`}</p>
      </div>
      <div className={styles.dataActions}>
        <a className={styles.actionLink} href={`/api/projects/${project.id}/export.xlsx`} download>
          Planilha
        </a>
        <ReportButton projectId={project.id} />
      </div>
    </header>
  );
}
