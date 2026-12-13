import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_CONTENT_TYPES,
  DOCUMENT_MAX_BYTES,
  formatBR,
  todayInSaoPaulo,
  type DocumentDto,
} from '@tony/shared';
import { api, ApiError, uploadToStorage } from '../../lib/api';
import { fmtBytes } from '../../lib/format';
import { qk } from '../../lib/query-keys';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Dialog } from '../../ui/Dialog';
import { Field, SelectField } from '../../ui/Field';
import { useToast } from '../../ui/Toast';
import { useProjectContext } from '../projects/ProjectLayout';
import styles from '../records.module.css';

type Category = (typeof DOCUMENT_CATEGORIES)[number];

const CATEGORY_LABEL: Record<Category, string> = {
  contrato: 'Contrato',
  art: 'ART',
  licenca: 'Licença',
  manual: 'Manual',
  relatorio: 'Relatório',
  outro: 'Outro',
};

const TYPES: readonly string[] = DOCUMENT_CONTENT_TYPES;

export function validateDocument(file: File): string | null {
  if (!TYPES.includes(file.type)) return 'Tipo de arquivo não aceito.';
  if (file.size > DOCUMENT_MAX_BYTES) return 'Arquivo maior que 100 MB.';
  return null;
}

/** Data de envio em `dd/mm/aaaa`, no fuso de São Paulo. */
const uploadedOn = (iso: string) => formatBR(todayInSaoPaulo(new Date(iso)));

export function DocumentsTab() {
  const { project } = useProjectContext();
  const projectId = project.id;
  const qc = useQueryClient();
  const toast = useToast();
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<DocumentDto | null>(null);

  const docs = useQuery({
    queryKey: qk.documents(projectId),
    queryFn: () => api<{ documents: DocumentDto[] }>(`/api/projects/${projectId}/documents`),
  });

  const del = useMutation({
    mutationFn: (id: string) => api(`/api/documents/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleting(null);
      void qc.invalidateQueries({ queryKey: qk.documents(projectId) });
    },
    onError: (e) => {
      setDeleting(null);
      toast.show({ text: e instanceof ApiError ? e.message : 'Não foi possível excluir o documento.', tone: 'error' });
    },
  });

  const all = docs.data?.documents ?? [];
  const groups = DOCUMENT_CATEGORIES.map((c) => ({ category: c, items: all.filter((d) => d.category === c) })).filter((g) => g.items.length > 0);

  return (
    <section aria-label="Documentos">
      <div className={styles.head}>
        <h2>Documentos</h2>
        <Button onClick={() => setUploading(true)}>Enviar documento</Button>
      </div>
      {docs.isLoading && <p role="status">Carregando…</p>}
      {docs.error && <p role="alert" className={styles.error}>{docs.error.message}</p>}
      {docs.data && groups.length === 0 && <p className={styles.readonly}>Nenhum documento enviado.</p>}
      <div className={styles.groups}>
        {groups.map((g) => (
          <div key={g.category}>
            <h3>{CATEGORY_LABEL[g.category]}</h3>
            <ul className={styles.docs}>
              {g.items.map((d) => (
                <li key={d.id} className={styles.doc}>
                  <div className={styles.docInfo}>
                    <strong>{d.name}</strong>
                    <span>{`${fmtBytes(d.sizeBytes)} · enviado em ${uploadedOn(d.createdAt)}`}</span>
                  </div>
                  <div className={styles.docActions}>
                    <a className={styles.linkButton} href={`/api/documents/${d.id}/download`} download>
                      Baixar
                    </a>
                    <Button variant="ghost" onClick={() => setDeleting(d)}>
                      Excluir
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {uploading && <UploadDialog projectId={projectId} onClose={() => setUploading(false)} />}
      {deleting && (
        <ConfirmDialog title="Excluir documento" confirmLabel="Excluir documento" onCancel={() => setDeleting(null)} onConfirm={() => del.mutate(deleting.id)}>
          {`O documento "${deleting.name}" sai do projeto e não pode ser recuperado.`}
        </ConfirmDialog>
      )}
    </section>
  );
}

type Phase = 'idle' | 'uploading' | 'confirming';

function UploadDialog({ projectId, onClose }: { projectId: string; onClose(): void }) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category>('outro');
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<ApiError | Error | null>(null);
  // Guardados para que "Tentar de novo" refaça só o que faltou.
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [stored, setStored] = useState(false);

  const busy = phase !== 'idle';
  const fields = error instanceof ApiError ? (error.fields ?? {}) : {};

  function pick(f: File | undefined) {
    setError(null);
    setDocumentId(null);
    setStored(false);
    if (!f) {
      setFile(null);
      setFileError(null);
      return;
    }
    const message = validateDocument(f);
    setFileError(message);
    setFile(message ? null : f);
    if (!message) setName(f.name.replace(/\.[^.]+$/, ''));
  }

  async function send() {
    if (!file) return;
    setError(null);
    let id = documentId;
    try {
      if (!stored) {
        setPhase('uploading');
        setProgress(0);
        const target = await api<{ documentId: string; uploadUrl: string; headers: Record<string, string> }>(
          `/api/projects/${projectId}/documents/upload-url`,
          { method: 'POST', body: { name, category, contentType: file.type, size: file.size } },
        );
        id = target.documentId;
        setDocumentId(id);
        await uploadToStorage(target.uploadUrl, target.headers, file, setProgress);
        setStored(true);
      }
      setPhase('confirming');
      await api(`/api/documents/${id}/confirm`, { method: 'POST' });
      void qc.invalidateQueries({ queryKey: qk.documents(projectId) });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Não foi possível enviar o documento.'));
      setPhase('idle');
    }
  }

  return (
    <Dialog title="Enviar documento" onClose={busy ? () => undefined : onClose}>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <div>
          <label htmlFor="doc-file">Arquivo</label>
          <input id="doc-file" type="file" accept={DOCUMENT_CONTENT_TYPES.join(',')} disabled={busy} onChange={(e) => pick(e.target.files?.[0])} />
          {fileError && <p role="alert" className={styles.error}>{fileError}</p>}
        </div>
        <Field label="Nome" value={name} error={fields.name} disabled={busy} onChange={(e) => setName(e.target.value)} maxLength={200} />
        <SelectField label="Categoria" value={category} error={fields.category} disabled={busy} onChange={(e) => setCategory(e.target.value as Category)}>
          {DOCUMENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </SelectField>
        {phase === 'uploading' && <progress max={1} value={progress} aria-label="Enviando documento" />}
        {phase === 'confirming' && <p role="status">Finalizando…</p>}
        {error && Object.keys(fields).length === 0 && <p role="alert" className={styles.error}>{error.message}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" disabled={busy || !file || name.trim() === ''}>
            {error && file ? 'Tentar de novo' : 'Enviar'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
