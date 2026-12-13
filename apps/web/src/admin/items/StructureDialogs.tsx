import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ItemCreate, ZoneCreate, type StageTemplatesResponse } from '@tony/shared';
import { api, ApiError } from '../../lib/api';
import { fmtPct } from '../../lib/format';
import { qk } from '../../lib/query-keys';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Dialog } from '../../ui/Dialog';
import { Field, SelectField } from '../../ui/Field';
import ui from '../../ui/ui.module.css';
import styles from './items.module.css';

export interface ZoneRef {
  id: string;
  code: string;
  name: string;
}

export interface ItemRef {
  id: string;
  zoneId: string;
  tag: string;
  name: string;
  weight: number;
}

type Errors = Record<string, string>;

/** Erros da API: `fields` vão para o campo; `code_taken`/`tag_taken` para o campo dado; o resto vira mensagem do diálogo. */
function placeError(e: unknown, uniqueField: string): { fields: Errors; message: string | null } {
  if (!(e instanceof ApiError)) throw e;
  const fields: Errors = { ...(e.fields ?? {}) };
  if (e.code === 'code_taken' || e.code === 'tag_taken') fields[uniqueField] = e.message;
  return { fields, message: Object.keys(fields).length > 0 ? null : e.message };
}

function useRefreshStructure(projectId: string) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: qk.project(projectId) });
}

function FormShell({ title, onClose, onSubmit, pending, message, submitLabel, children }: {
  title: string;
  onClose(): void;
  onSubmit(): void;
  pending: boolean;
  message: string | null;
  submitLabel: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        noValidate
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        {message && (
          <p role="alert" className={styles.formError}>
            {message}
          </p>
        )}
        {children}
        <div className={ui.actions}>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={pending}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function ZoneDialog({ projectId, zone, onClose }: { projectId: string; zone?: ZoneRef; onClose(): void }) {
  const refresh = useRefreshStructure(projectId);
  const [code, setCode] = useState(zone?.code ?? '');
  const [name, setName] = useState(zone?.name ?? '');
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: ZoneCreate) =>
      zone
        ? api(`/api/zones/${zone.id}`, { method: 'PATCH', body })
        : api(`/api/projects/${projectId}/zones`, { method: 'POST', body }),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
    onError: (e) => {
      const placed = placeError(e, 'code');
      setErrors(placed.fields);
      setMessage(placed.message);
    },
  });

  const submit = () => {
    setMessage(null);
    const parsed = ZoneCreate.safeParse({ code, name });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  };

  return (
    <FormShell title={zone ? 'Editar zona' : 'Nova zona'} onClose={onClose} onSubmit={submit} pending={save.isPending} message={message} submitLabel="Salvar">
      <Field label="Código" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} error={errors.code} />
      <Field label="Nome" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
    </FormShell>
  );
}

interface ItemDialogProps {
  projectId: string;
  zones: ZoneRef[];
  /** Presente na edição. */
  item?: ItemRef;
  /** Zona sugerida na criação. */
  defaultZoneId?: string;
  onClose(): void;
}

export function ItemDialog({ projectId, zones, item, defaultZoneId, onClose }: ItemDialogProps) {
  const refresh = useRefreshStructure(projectId);
  const [zoneId, setZoneId] = useState(item?.zoneId ?? defaultZoneId ?? zones[0]?.id ?? '');
  const [tag, setTag] = useState(item?.tag ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const [kind, setKind] = useState<'equipment' | 'civil'>('equipment');
  const [weight, setWeight] = useState(String(item?.weight ?? 1));
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string | null>(null);

  const templates = useQuery({
    queryKey: qk.stageTemplates,
    queryFn: () => api<StageTemplatesResponse>('/api/stage-templates'),
    enabled: !item,
  });
  const template = templates.data?.templates.find((t) => t.key === kind);

  const save = useMutation({
    mutationFn: (body: ItemCreate) =>
      item
        ? api(`/api/items/${item.id}`, { method: 'PATCH', body: { zoneId: body.zoneId, tag: body.tag, name: body.name, weight: body.weight } })
        : api(`/api/projects/${projectId}/items`, { method: 'POST', body }),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
    onError: (e) => {
      const placed = placeError(e, 'tag');
      setErrors(placed.fields);
      setMessage(placed.message);
    },
  });

  const submit = () => {
    setMessage(null);
    // Zona e tipo vêm de listas fechadas; a API confere o resto.
    const parsed = ItemCreate.pick({ tag: true, name: true, weight: true }).safeParse({
      tag,
      name,
      weight: weight.trim() === '' ? NaN : Number(weight.replace(',', '.')),
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    save.mutate({ zoneId, kind, ...parsed.data });
  };

  return (
    <FormShell title={item ? 'Editar item' : 'Novo item'} onClose={onClose} onSubmit={submit} pending={save.isPending} message={message} submitLabel="Salvar">
      <SelectField label="Zona" value={zoneId} onChange={(e) => setZoneId(e.target.value)} error={errors.zoneId}>
        {zones.map((z) => (
          <option key={z.id} value={z.id}>
            {`${z.code} · ${z.name}`}
          </option>
        ))}
      </SelectField>
      <Field label="Tag" autoComplete="off" value={tag} onChange={(e) => setTag(e.target.value)} error={errors.tag} />
      <Field label="Nome" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
      {!item && (
        <>
          <SelectField label="Tipo" value={kind} onChange={(e) => setKind(e.target.value as 'equipment' | 'civil')} error={errors.kind}>
            <option value="equipment">Equipamento</option>
            <option value="civil">Obra civil</option>
          </SelectField>
          {template && (
            <div aria-label="Etapas do tipo">
              <p className={styles.templateTitle}>{`Etapas (${template.name})`}</p>
              <ol className={styles.templateStages}>
                {template.stages.map((s) => (
                  <li key={s.name}>{`${s.name} · peso ${fmtPct(s.weight)}`}</li>
                ))}
              </ol>
            </div>
          )}
        </>
      )}
      <Field label="Peso no projeto" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} error={errors.weight} />
    </FormShell>
  );
}

/** Confirmação que mostra a mensagem da API (por ex. `zone_not_empty`) sem fechar. */
function useDelete(path: string, projectId: string, onDone: () => void) {
  const refresh = useRefreshStructure(projectId);
  const [error, setError] = useState<string | null>(null);
  const del = useMutation({
    mutationFn: () => api(path, { method: 'DELETE' }),
    onSuccess: async () => {
      await refresh();
      onDone();
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Não foi possível excluir.'),
  });
  return { error, run: () => del.mutate() };
}

export function DeleteZoneDialog({ projectId, zone, onClose }: { projectId: string; zone: ZoneRef; onClose(): void }) {
  const { error, run } = useDelete(`/api/zones/${zone.id}`, projectId, onClose);
  return (
    <ConfirmDialog title="Excluir zona" confirmLabel="Excluir" onCancel={onClose} onConfirm={run}>
      {`Excluir a zona ${zone.code} · ${zone.name}?`}
      {error && (
        <span role="alert" className={styles.dialogError}>
          {error}
        </span>
      )}
    </ConfirmDialog>
  );
}

export function DeleteItemDialog({ projectId, item, onClose, onDeleted }: { projectId: string; item: ItemRef; onClose(): void; onDeleted(): void }) {
  const { error, run } = useDelete(`/api/items/${item.id}`, projectId, onDeleted);
  return (
    <ConfirmDialog title={`Excluir ${item.tag}`} confirmLabel="Excluir" onCancel={onClose} onConfirm={run}>
      {'O item e todo o histórico dele saem do projeto.'}
      {error && (
        <span role="alert" className={styles.dialogError}>
          {error}
        </span>
      )}
    </ConfirmDialog>
  );
}
