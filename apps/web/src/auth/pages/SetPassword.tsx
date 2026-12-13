import { Link, useNavigate, useSearchParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { NewPassword, type MeResponse } from '@tony/shared';
import { api } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { homeFor } from '../session';
import styles from '../auth.module.css';

const Form = z
  .object({ password: NewPassword, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'As senhas não conferem.' });
type Form = z.infer<typeof Form>;

/** `invite`: `/criar-senha` (cria a sessão). `reset`: `/redefinir-senha` (volta ao login). */
export function SetPassword({ mode }: { mode: 'invite' | 'reset' }) {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const qc = useQueryClient();
  const submit = useMutation({
    mutationFn: async (password: string) => {
      const body = { token, password };
      if (mode === 'invite') return api<MeResponse>('/api/auth/invite/accept', { method: 'POST', body });
      await api<void>('/api/auth/password-reset/confirm', { method: 'POST', body });
      return null;
    },
    onSuccess: (me) => {
      if (me) {
        qc.setQueryData(qk.me, me);
        void navigate(homeFor(me.user), { replace: true });
      } else {
        void navigate('/entrar', { replace: true, state: { notice: 'Senha definida. Entre com seu e-mail e a nova senha.' } });
      }
    },
  });
  const { register, handleSubmit, formState } = useForm<Form>({
    resolver: zodResolver(Form),
    defaultValues: { password: '', confirm: '' },
  });

  return (
    <main className={styles.page}>
      <form className={styles.card} noValidate onSubmit={handleSubmit((v) => submit.mutate(v.password))}>
        <h1>{mode === 'invite' ? 'Criar senha' : 'Redefinir senha'}</h1>
        {(submit.error || !token) && (
          <p role="alert" className={styles.alert}>
            {submit.error?.message ?? 'Link inválido ou expirado.'} <Link to="/recuperar-senha">Pedir um novo link</Link>
          </p>
        )}
        <Field label="Nova senha" type="password" autoComplete="new-password" error={formState.errors.password?.message} {...register('password')} />
        <Field label="Confirmar senha" type="password" autoComplete="new-password" error={formState.errors.confirm?.message} {...register('confirm')} />
        <Button type="submit" disabled={submit.isPending || !token}>
          Salvar senha
        </Button>
      </form>
    </main>
  );
}
