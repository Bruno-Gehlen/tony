import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LoginBody, MeResponse, Role, SessionUser } from '@tony/shared';
import { api, ApiError } from '../lib/api';
import { qk } from '../lib/query-keys';
import { NoAccess } from './NoAccess';

type MeData = { user: SessionUser | null };

export function homeFor(user: SessionUser): string {
  return user.role === 'client' ? '/p' : '/admin/projetos';
}

/** Só caminhos internos: sem caracteres de controle nem barra invertida, e que resolvem para a mesma origem. */
export function safeReturnPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || /[\u0000-\u001f\u007f\\]/.test(value)) return null;
  try {
    const url = new URL(value, 'http://x');
    if (url.origin !== 'http://x') return null;
    const path = url.pathname + url.search + url.hash;
    return path.startsWith('//') ? null : path;
  } catch {
    return null;
  }
}

export function useMe(): { user: SessionUser | null; isLoading: boolean } {
  const q = useQuery<MeData>({
    queryKey: qk.me,
    queryFn: async () => {
      try {
        return await api<MeResponse>('/api/auth/me');
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return { user: null };
        throw e;
      }
    },
  });
  return { user: q.data?.user ?? null, isLoading: q.isLoading };
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LoginBody) => api<MeResponse>('/api/auth/login', { method: 'POST', body }),
    onSuccess: (me) => qc.setQueryData(qk.me, me),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => api<void>('/api/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      qc.clear();
      void navigate('/entrar');
    },
  });
}

export function RequireRole({ roles, children }: { roles: Role[]; children?: ReactNode }) {
  const { user, isLoading } = useMe();
  const location = useLocation();
  if (isLoading) return <p role="status">Carregando…</p>;
  if (!user) {
    const voltar = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/entrar?voltar=${voltar}`} replace />;
  }
  if (!roles.includes(user.role)) return <NoAccess />;
  return <>{children ?? <Outlet />}</>;
}
