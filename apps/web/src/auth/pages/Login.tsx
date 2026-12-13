import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { LoginBody } from '@tony/shared';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { homeFor, safeReturnPath, useLogin, useMe } from '../session';
import styles from '../auth.module.css';

export function Login() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useMe();
  const login = useLogin();
  const notice = (location.state as { notice?: string } | null)?.notice;
  const { register, handleSubmit, formState } = useForm<LoginBody>({
    resolver: zodResolver(LoginBody),
    defaultValues: { email: '', password: '' },
  });

  const target = (u: Parameters<typeof homeFor>[0]) => safeReturnPath(params.get('voltar')) ?? homeFor(u);
  if (user && !login.isPending && !login.isSuccess) return <Navigate to={target(user)} replace />;

  return (
    <main className={styles.page}>
      <form
        className={styles.card}
        noValidate
        onSubmit={handleSubmit((values) =>
          login.mutate(values, { onSuccess: (me) => void navigate(target(me.user), { replace: true }) }),
        )}
      >
        <h1>Entrar</h1>
        {notice && <p className={styles.notice}>{notice}</p>}
        {login.error && (
          <p role="alert" className={styles.alert}>
            {login.error.message}
          </p>
        )}
        <Field label="E-mail" type="email" autoComplete="username" error={formState.errors.email?.message} {...register('email')} />
        <Field label="Senha" type="password" autoComplete="current-password" error={formState.errors.password?.message} {...register('password')} />
        <Button type="submit" disabled={login.isPending}>
          Entrar
        </Button>
        <div className={styles.links}>
          <Link to="/recuperar-senha">Esqueci minha senha</Link>
        </div>
      </form>
    </main>
  );
}
