import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { OrgCreate, type OrgOut, type UserOut } from '@tony/shared';
import { api, ApiError } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { useIsMobile } from '../../lib/use-media';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { EmptyState } from '../../ui/EmptyState';
import { Field } from '../../ui/Field';
import styles from '../../ui/ui.module.css';
import pageStyles from '../admin.module.css';

interface FormValues {
  name: string;
  cnpj: string;
}

function OrgForm({ org, onDone }: { org?: OrgOut; onDone(): void }) {
  const qc = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const factory = org?.kind === 'factory';
  const { register, handleSubmit, setError, formState } = useForm<FormValues>({
    defaultValues: { name: org?.name ?? '', cnpj: org?.cnpj ?? '' },
  });
  const { errors, isSubmitting } = formState;

  const save = useMutation({
    mutationFn: (v: FormValues) =>
      org
        ? api(`/api/orgs/${org.id}`, { method: 'PATCH', body: factory ? { name: v.name } : { name: v.name, cnpj: v.cnpj || null } })
        : api('/api/orgs', { method: 'POST', body: { name: v.name, kind: 'client', cnpj: v.cnpj || null } satisfies OrgCreate }),
  });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await save.mutateAsync(values);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      let placed = false;
      for (const [field, message] of Object.entries(e.fields ?? {})) {
        if (field === 'name' || field === 'cnpj') {
          setError(field, { message });
          placed = true;
        }
      }
      if (!placed) setFormError(e.message);
      return;
    }
    await qc.invalidateQueries({ queryKey: qk.orgs });
    onDone();
  });

  return (
    <form noValidate onSubmit={(e) => void submit(e)}>
      {formError && (
        <p role="alert" className={pageStyles.formError}>
          {formError}
        </p>
      )}
      <Field label="Nome" error={errors.name?.message} {...register('name', { required: 'Informe o nome.' })} />
      {!factory && <Field label="CNPJ" error={errors.cnpj?.message} {...register('cnpj')} />}
      <div className={styles.actions}>
        <Button variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          Salvar
        </Button>
      </div>
    </form>
  );
}

export function OrgsPage() {
  const isMobile = useIsMobile();
  const [dialog, setDialog] = useState<{ org?: OrgOut } | null>(null);
  const orgsQ = useQuery({ queryKey: qk.orgs, queryFn: () => api<{ orgs: OrgOut[] }>('/api/orgs') });
  const usersQ = useQuery({ queryKey: qk.users, queryFn: () => api<{ users: UserOut[] }>('/api/users') });

  const orgs = orgsQ.data?.orgs ?? [];
  const clients = orgs.filter((o) => o.kind === 'client');
  const factories = orgs.filter((o) => o.kind === 'factory');
  const countOf = (id: string) => (usersQ.data?.users ?? []).filter((u) => u.orgId === id).length;

  return (
    <>
      <div className={pageStyles.pageHead}>
        <h1>Clientes</h1>
        <Button onClick={() => setDialog({})}>Novo cliente</Button>
      </div>

      {orgsQ.isLoading && <p role="status">Carregando…</p>}
      {orgsQ.error && <p role="alert">{orgsQ.error.message}</p>}
      {orgsQ.data && clients.length === 0 && <EmptyState text="Nenhum cliente ainda." />}

      {clients.length > 0 &&
        (isMobile ? (
          <div className={pageStyles.cards}>
            {clients.map((o) => (
              <div key={o.id} className={pageStyles.cardLink}>
                <strong>{o.name}</strong>
                <span className={pageStyles.muted}>{`${o.cnpj ?? 'Sem CNPJ'} · ${countOf(o.id)} usuários`}</span>
                <Button variant="ghost" aria-label={`Editar ${o.name}`} onClick={() => setDialog({ org: o })}>
                  Editar
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <table className={pageStyles.table}>
            <thead>
              <tr>
                <th>Nome</th>
                <th>CNPJ</th>
                <th>Usuários</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((o) => (
                <tr key={o.id}>
                  <td>{o.name}</td>
                  <td>{o.cnpj ?? '—'}</td>
                  <td>{countOf(o.id)}</td>
                  <td>
                    <Button variant="ghost" aria-label={`Editar ${o.name}`} onClick={() => setDialog({ org: o })}>
                      Editar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}

      {factories.length > 0 && (
        <section className={pageStyles.section}>
          <h2>Fábrica</h2>
          {factories.map((o) => (
            <div key={o.id} className={pageStyles.personRow}>
              <span>{o.name}</span>
              <Button variant="ghost" aria-label={`Editar ${o.name}`} onClick={() => setDialog({ org: o })}>
                Editar
              </Button>
            </div>
          ))}
        </section>
      )}

      {dialog && (
        <Dialog title={dialog.org ? 'Editar organização' : 'Novo cliente'} onClose={() => setDialog(null)}>
          <OrgForm {...(dialog.org ? { org: dialog.org } : {})} onDone={() => setDialog(null)} />
        </Dialog>
      )}
    </>
  );
}
