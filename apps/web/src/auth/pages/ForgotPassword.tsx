import { Link } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { PasswordResetRequestBody } from '@tony/shared';
import { api } from '../../lib/api';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import styles from '../auth.module.css';

export function ForgotPassword() {
  const request = useMutation({
    mutationFn: (body: PasswordResetRequestBody) => api<void>('/api/auth/password-reset/request', { method: 'POST', body }),
  });
  const { register, handleSubmit, formState } = useForm<PasswordResetRequestBody>({
    resolver: zodResolver(PasswordResetRequestBody),
    defaultValues: { email: '' },
  });

  return (
    <main className={styles.page}>
      <form className={styles.card} noValidate onSubmit={handleSubmit((v) => request.mutate(v))}>
        <h1>Recuperar senha</h1>
        {request.isSuccess ? (
          <p role="status">Se o e-mail estiver cadastrado, você vai receber um link.</p>
        ) : (
          <>
            {request.error && (
              <p role="alert" className={styles.alert}>
                {request.error.message}
              </p>
            )}
            <Field label="E-mail" type="email" autoComplete="username" error={formState.errors.email?.message} {...register('email')} />
            <Button type="submit" disabled={request.isPending}>
              Enviar link
            </Button>
          </>
        )}
        <div className={styles.links}>
          <Link to="/entrar">Voltar para o login</Link>
        </div>
      </form>
    </main>
  );
}
