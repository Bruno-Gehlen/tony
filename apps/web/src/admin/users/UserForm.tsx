import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { UserCreate, UserUpdate, type OrgOut, type Role, type UserOut } from '@tony/shared';
import { api, ApiError } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { Button } from '../../ui/Button';
import { Field, SelectField } from '../../ui/Field';
import { useToast } from '../../ui/Toast';
import styles from '../../ui/ui.module.css';
import pageStyles from '../admin.module.css';

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administrador',
  leader: 'Líder de montagem',
  client: 'Cliente',
};

/** Fábrica → Administrador/Líder; cliente → Cliente. */
export function rolesFor(kind: OrgOut['kind'] | undefined): Role[] {
  if (kind === 'client') return ['client'];
  if (kind === 'factory') return ['admin', 'leader'];
  return [];
}

export function userStatus(u: UserOut): string {
  if (!u.active) return 'Desativado';
  return u.hasPassword ? 'Ativo' : 'Convite pendente';
}

const KNOWN = ['orgId', 'name', 'email', 'role', 'jobTitle'] as const;

interface Props {
  orgs: OrgOut[];
  fixedOrgId?: string;
  onDone(): void;
}

export function UserForm({ orgs, fixedOrgId, onDone }: Props) {
  const qc = useQueryClient();
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const initialOrg = fixedOrgId ?? '';
  const { register, handleSubmit, setError, setValue, watch, formState } = useForm<UserCreate>({
    resolver: zodResolver(UserCreate),
    defaultValues: {
      orgId: initialOrg,
      name: '',
      email: '',
      role: fixedOrgId ? 'client' : undefined,
      jobTitle: '',
    },
  });
  const { errors, isSubmitting } = formState;
  const orgId = watch('orgId');
  const kind = orgs.find((o) => o.id === orgId)?.kind;
  const roles = rolesFor(kind);

  const create = useMutation({
    mutationFn: (body: UserCreate) => api<{ user: UserOut }>('/api/users', { method: 'POST', body }),
  });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await create.mutateAsync(values);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      let placed = false;
      for (const [field, message] of Object.entries(e.fields ?? {})) {
        const name = KNOWN.find((k) => k === field);
        if (name) {
          setError(name, { message });
          placed = true;
        }
      }
      if (e.code === 'email_taken') {
        setError('email', { message: e.message });
        placed = true;
      }
      if (!placed) setFormError(e.message);
      return;
    }
    await qc.invalidateQueries({ queryKey: qk.users });
    toast.show({ text: 'Convite enviado.', durationMs: 4000 });
    onDone();
  });

  return (
    <form noValidate onSubmit={(e) => void submit(e)}>
      {formError && (
        <p role="alert" className={pageStyles.formError}>
          {formError}
        </p>
      )}
      <SelectField
        label="Organização"
        error={errors.orgId?.message}
        disabled={fixedOrgId !== undefined}
        {...register('orgId', {
          onChange: (e: { target: { value: string } }) => {
            const next = rolesFor(orgs.find((o) => o.id === e.target.value)?.kind);
            setValue('role', next[0] as Role, { shouldValidate: false });
          },
        })}
      >
        <option value="">Selecione…</option>
        {orgs.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </SelectField>
      <Field label="Nome" error={errors.name?.message} {...register('name')} />
      <Field label="E-mail" type="email" autoComplete="off" error={errors.email?.message} {...register('email')} />
      <SelectField label="Papel" error={errors.role?.message} disabled={roles.length === 0 || fixedOrgId !== undefined} {...register('role')}>
        {roles.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABEL[r]}
          </option>
        ))}
      </SelectField>
      <Field label="Cargo" error={errors.jobTitle?.message} {...register('jobTitle')} />
      <div className={styles.actions}>
        <Button variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          Enviar convite
        </Button>
      </div>
    </form>
  );
}

export function UserEditForm({ user, onDone }: { user: UserOut; onDone(): void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState } = useForm<UserUpdate>({
    resolver: zodResolver(UserUpdate),
    defaultValues: { name: user.name, jobTitle: user.jobTitle ?? '' },
  });
  const { errors, isSubmitting } = formState;

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api(`/api/users/${user.id}`, { method: 'PATCH', body: values });
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      let placed = false;
      for (const [field, message] of Object.entries(e.fields ?? {})) {
        if (field === 'name' || field === 'jobTitle') {
          setError(field, { message });
          placed = true;
        }
      }
      if (!placed) setFormError(e.message);
      return;
    }
    await qc.invalidateQueries({ queryKey: qk.users });
    toast.show({ text: 'Usuário salvo.', durationMs: 4000 });
    onDone();
  });

  return (
    <form noValidate onSubmit={(e) => void submit(e)}>
      {formError && (
        <p role="alert" className={pageStyles.formError}>
          {formError}
        </p>
      )}
      <Field label="Nome" error={errors.name?.message} {...register('name')} />
      <Field label="Cargo" error={errors.jobTitle?.message} {...register('jobTitle')} />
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
