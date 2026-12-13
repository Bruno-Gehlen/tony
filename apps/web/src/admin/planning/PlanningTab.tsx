import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PlanningResponse } from '@tony/shared';
import { api, ApiError } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { useIsMobile } from '../../lib/use-media';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { StaleNotice } from '../../ui/StaleNotice';
import { useToast } from '../../ui/Toast';
import ui from '../../ui/ui.module.css';
import adminStyles from '../admin.module.css';
import { useProjectContext } from '../projects/ProjectLayout';
import { BaselineSection } from './BaselineSection';
import { ImportDialog, type ImportPreview } from './ImportDialog';
import { PlanningGrid } from './PlanningGrid';
import { isDirty, toPut, validateDraft, type Draft } from './planning-model';
import { ZoneFillDialog } from './ZoneFillDialog';
import styles from './planning.module.css';

function serverErrors(e: unknown): string[] {
  if (e instanceof ApiError) return [e.message, ...Object.values(e.fields ?? {})];
  return [e instanceof Error ? e.message : 'Não foi possível salvar.'];
}

export function PlanningTab() {
  const { project, zones } = useProjectContext();
  const projectId = project.id;
  const qc = useQueryClient();
  const toast = useToast();
  const mobile = useIsMobile();

  const q = useQuery({
    queryKey: qk.planning(projectId),
    queryFn: () => api<PlanningResponse>(`/api/projects/${projectId}/planning`),
  });

  const [edits, setEdits] = useState<Draft | null>(null);
  const [saveErrors, setSaveErrors] = useState<string[]>([]);
  const [filling, setFilling] = useState(false);
  const [importGate, setImportGate] = useState(false);
  const [preview, setPreview] = useState<{ file: File; data: ImportPreview } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const data = q.data;
  const draft: Draft | null = data ? (edits ?? { contractDelivery: data.contractDelivery, items: data.items }) : null;
  const dirty = !!data && !!edits && isDirty(data, edits);
  const problems = draft ? validateDraft(draft) : [];

  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [dirty]);

  const save = useMutation({
    mutationFn: (d: Draft) => {
      if (!data) throw new Error('Planejamento não carregado.');
      return api<void>(`/api/projects/${projectId}/planning`, { method: 'PUT', body: toPut(data, d) });
    },
    onSuccess: async (_r, d) => {
      setSaveErrors([]);
      qc.setQueryData<PlanningResponse>(qk.planning(projectId), d);
      setEdits(null);
      toast.show({ text: 'Planejamento salvo.', durationMs: 4000 });
      await qc.invalidateQueries({ queryKey: qk.project(projectId) });
    },
    onError: (e) => setSaveErrors(serverErrors(e)),
  });

  const upload = useMutation({
    mutationFn: ({ file, apply }: { file: File; apply: boolean }) => {
      const form = new FormData();
      form.append('file', file);
      return api<ImportPreview>(`/api/projects/${projectId}/planning/import?apply=${apply ? 1 : 0}`, {
        method: 'POST',
        form,
      });
    },
  });

  async function onFile(file: File | undefined) {
    if (!file) return;
    setImportError(null);
    setApplyError(null);
    try {
      const res = await upload.mutateAsync({ file, apply: false });
      setPreview({ file, data: res });
    } catch (e) {
      const body = e instanceof ApiError ? (e.body as Partial<ImportPreview> | undefined) : undefined;
      if (e instanceof ApiError && e.status === 400 && body?.errors?.length) {
        setPreview({ file, data: { changes: body.changes ?? [], errors: body.errors } });
      } else {
        setImportError(e instanceof Error ? e.message : 'Não foi possível ler a planilha.');
      }
    }
  }

  async function applyImport() {
    if (!preview) return;
    setApplyError(null);
    try {
      await upload.mutateAsync({ file: preview.file, apply: true });
      setPreview(null);
      setEdits(null);
      await qc.invalidateQueries({ queryKey: qk.project(projectId) });
      toast.show({ text: 'Planilha aplicada.', durationMs: 4000 });
    } catch (e) {
      setApplyError(e instanceof Error ? e.message : 'Não foi possível aplicar a planilha.');
    }
  }

  function startImport() {
    if (dirty) setImportGate(true);
    else fileInput.current?.click();
  }

  if (q.isLoading) return <p role="status">Carregando…</p>;
  if (q.error && !data) return <p role="alert">{q.error.message}</p>;
  if (!data || !draft) return null;

  const problemIds = new Set(problems.map((p) => p.itemId));
  const shownErrors = [...problems.map((p) => p.message), ...saveErrors];
  const setItems = (itemId: string, fn: Parameters<React.ComponentProps<typeof PlanningGrid>['onChange']>[1]) => {
    setSaveErrors([]);
    setEdits({ ...draft, items: draft.items.map((i) => (i.itemId === itemId ? fn(i) : i)) });
  };

  return (
    <div>
      {q.error && <StaleNotice />}
      {mobile && <p className={styles.notice}>O planejamento é feito no computador.</p>}

      {!mobile && (
        <div className={styles.bar}>
          <Field
            label="Data contratual de entrega"
            type="date"
            value={draft.contractDelivery}
            onChange={(e) => {
              setSaveErrors([]);
              setEdits({ ...draft, contractDelivery: e.target.value });
            }}
          />
          <Button variant="ghost" onClick={() => setFilling(true)}>
            Preencher por zona
          </Button>
          <a className={adminStyles.linkButton} href={`/api/projects/${projectId}/planning/template.xlsx`} download>
            Baixar modelo (.xlsx)
          </a>
          <Button variant="ghost" onClick={startImport}>
            Importar planilha
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".xlsx,.csv"
            aria-label="Arquivo da planilha"
            className={styles.srOnly}
            tabIndex={-1}
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <Button
            onClick={() => save.mutate(draft)}
            disabled={!dirty || problems.length > 0 || save.isPending}
          >
            Salvar planejamento
          </Button>
        </div>
      )}

      {importError && (
        <p role="alert" className={ui.error}>
          {importError}
        </p>
      )}
      {shownErrors.length > 0 && !mobile && (
        <div role="alert" className={styles.errors}>
          <strong>Corrija antes de salvar:</strong>
          <ul>
            {shownErrors.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      {draft.items.length === 0 ? (
        <p>Este projeto ainda não tem itens. Cadastre os itens na aba Itens e progresso.</p>
      ) : (
        <PlanningGrid items={draft.items} zones={zones} readOnly={mobile} problemIds={problemIds} onChange={setItems} />
      )}

      {!mobile && <BaselineSection projectId={projectId} />}

      {filling && (
        <ZoneFillDialog
          draft={draft}
          zones={zones}
          onClose={() => setFilling(false)}
          onApply={(next) => {
            setSaveErrors([]);
            setEdits(next);
            setFilling(false);
          }}
        />
      )}

      {preview && (
        <ImportDialog
          preview={preview.data}
          applying={upload.isPending}
          applyError={applyError}
          onApply={() => void applyImport()}
          onClose={() => setPreview(null)}
        />
      )}

      {importGate && (
        <Dialog title="Alterações não salvas" onClose={() => setImportGate(false)}>
          <p>Há alterações não salvas no planejamento. Salve o planejamento ou descarte as alterações antes de importar.</p>
          <div className={ui.actions}>
            <Button variant="ghost" onClick={() => setImportGate(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => {
                setEdits(null);
                setSaveErrors([]);
                setImportGate(false);
                fileInput.current?.click();
              }}
            >
              Descartar alterações
            </Button>
          </div>
        </Dialog>
      )}

      {blocker.state === 'blocked' && (
        <Dialog title="Sair do planejamento?" onClose={() => blocker.reset()}>
          <p>Há alterações não salvas no planejamento. Sair mesmo assim?</p>
          <div className={ui.actions}>
            <Button variant="ghost" onClick={() => blocker.reset()}>
              Ficar
            </Button>
            <Button onClick={() => blocker.proceed()}>Sair mesmo assim</Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
