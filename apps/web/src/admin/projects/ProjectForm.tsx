import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { PROJECT_STATUS_LABEL, ProjectCreate, ProjectUpdate, type ProjectOut, type ProjectStatus } from '@tony/shared';
import { ApiError } from '../../lib/api';
import { Button } from '../../ui/Button';
import { Field, SelectField } from '../../ui/Field';
import styles from '../../ui/ui.module.css';
import pageStyles from '../admin.module.css';

/** Criação usa ProjectCreate; na edição o responsável técnico também segue no formulário. */
const ProjectFormSchema = ProjectCreate.extend({
  signerName: ProjectUpdate.shape.signerName,
  signerRole: ProjectUpdate.shape.signerRole,
  signerRegistry: ProjectUpdate.shape.signerRegistry,
});
type ProjectFormFields = z.infer<typeof ProjectFormSchema>;

export type ProjectFormValues = ProjectFormFields & { showDemoModel: boolean };

interface Props {
  /** Presente na edição; ausente na criação. */
  initial?: ProjectOut;
  submitLabel: string;
  onSubmit(values: ProjectFormValues): Promise<void>;
  onCancel(): void;
}

const STATUSES = Object.keys(PROJECT_STATUS_LABEL) as ProjectStatus[];

export function ProjectForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const [showDemoModel, setShowDemoModel] = useState(initial?.showDemoModel ?? false);
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState } = useForm<ProjectFormFields>({
    resolver: zodResolver(ProjectFormSchema),
    defaultValues: {
      code: initial?.code ?? '',
      name: initial?.name ?? '',
      city: initial?.city ?? '',
      state: initial?.state ?? '',
      contractDate: initial?.contractDate ?? '',
      contractDelivery: initial?.contractDelivery ?? '',
      status: initial?.status ?? 'design',
      ...(initial && {
        signerName: initial.signerName ?? '',
        signerRole: initial.signerRole ?? '',
        signerRegistry: initial.signerRegistry ?? '',
      }),
    },
  });
  const { errors, isSubmitting } = formState;

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await onSubmit({ ...values, showDemoModel });
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      const known = [
        'code',
        'name',
        'city',
        'state',
        'contractDate',
        'contractDelivery',
        'status',
        'signerName',
        'signerRole',
        'signerRegistry',
      ] as const;
      let placed = false;
      for (const [field, message] of Object.entries(e.fields ?? {})) {
        const name = known.find((k) => k === field);
        if (name) {
          setError(name, { message });
          placed = true;
        }
      }
      if (e.code === 'code_taken') {
        setError('code', { message: e.message });
        placed = true;
      }
      if (!placed) setFormError(e.message);
    }
  });

  return (
    <form noValidate onSubmit={(e) => void submit(e)}>
      {formError && (
        <p role="alert" className={pageStyles.formError}>
          {formError}
        </p>
      )}
      <Field label="Código" autoComplete="off" error={errors.code?.message} {...register('code')} />
      <Field label="Nome" error={errors.name?.message} {...register('name')} />
      <Field label="Cidade" error={errors.city?.message} {...register('city')} />
      <Field label="UF" maxLength={2} autoComplete="off" error={errors.state?.message} {...register('state')} />
      <Field label="Data do contrato" type="date" error={errors.contractDate?.message} {...register('contractDate')} />
      <Field label="Entrega contratual" type="date" error={errors.contractDelivery?.message} {...register('contractDelivery')} />
      <SelectField label="Status" error={errors.status?.message} {...register('status')}>
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {PROJECT_STATUS_LABEL[s]}
          </option>
        ))}
      </SelectField>
      {initial && (
        <fieldset className={styles.group}>
          <legend>Responsável técnico (assina o relatório PDF)</legend>
          <Field label="Nome" autoComplete="off" error={errors.signerName?.message} {...register('signerName')} />
          <Field label="Cargo" autoComplete="off" error={errors.signerRole?.message} {...register('signerRole')} />
          <Field
            label="Registro profissional"
            placeholder="CREA 000000/UF"
            autoComplete="off"
            error={errors.signerRegistry?.message}
            {...register('signerRegistry')}
          />
        </fieldset>
      )}
      {initial && (
        <label className={styles.check}>
          <input type="checkbox" checked={showDemoModel} onChange={(e) => setShowDemoModel(e.target.checked)} />
          Mostrar modelo ilustrativo
        </label>
      )}
      <div className={styles.actions}>
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
