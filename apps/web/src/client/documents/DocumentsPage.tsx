import { useQuery } from '@tanstack/react-query';
import { DOCUMENT_CATEGORIES, formatBR, todayInSaoPaulo, type DocumentDto } from '@tony/shared';
import { api, type ApiError } from '../../lib/api';
import { fmtBytes } from '../../lib/format';
import { qk } from '../../lib/query-keys';
import { EmptyState } from '../../ui/EmptyState';
import { useClientProject } from '../use-client-project';
import styles from '../photos/photos.module.css';

type DocumentsResponse = { documents: DocumentDto[] };

const CATEGORY_LABEL: Record<(typeof DOCUMENT_CATEGORIES)[number], string> = {
  contrato: 'Contrato',
  art: 'ARTs',
  licenca: 'Licenças',
  manual: 'Manuais',
  relatorio: 'Relatórios',
  outro: 'Outros',
};

export function DocumentsPage() {
  const { projectId } = useClientProject();
  const docs = useQuery<DocumentsResponse, ApiError>({
    queryKey: qk.documents(projectId),
    queryFn: () => api<DocumentsResponse>(`/api/projects/${projectId}/documents`),
  });

  if (docs.isLoading) return <p role="status">Carregando…</p>;
  if (docs.error && !docs.data) return <p role="alert">{docs.error.message}</p>;
  const all = docs.data?.documents ?? [];

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Documentos</h1>
      {all.length === 0 ? (
        <EmptyState text="Nenhum documento disponível ainda." />
      ) : (
        <div className={styles.docs}>
          {DOCUMENT_CATEGORIES.map((cat) => {
            const rows = all.filter((d) => d.category === cat);
            if (rows.length === 0) return null;
            const headingId = `docs-${cat}`;
            return (
              <section key={cat} className={styles.docGroup}>
                <h2 id={headingId}>{CATEGORY_LABEL[cat]}</h2>
                <ul className={styles.docList} aria-labelledby={headingId}>
                  {rows.map((d) => (
                    <li key={d.id} className={styles.docRow}>
                      <span className={styles.docName}>{d.name}</span>
                      <span className={styles.docMeta}>{fmtBytes(d.sizeBytes)}</span>
                      <span className={styles.docMeta}>{formatBR(todayInSaoPaulo(new Date(d.createdAt)))}</span>
                      <a className={styles.docDownload} href={`/api/documents/${d.id}/download`} aria-label={`Baixar ${d.name}`}>
                        Baixar
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
