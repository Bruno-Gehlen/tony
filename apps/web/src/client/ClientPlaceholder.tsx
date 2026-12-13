import { useQuery } from '@tanstack/react-query';
import type { z } from 'zod';
import type { ProjectListResponse } from '@tony/shared';
import { api } from '../lib/api';
import { qk } from '../lib/query-keys';
import { Button } from '../ui/Button';
import { useLogout } from '../auth/session';

export function ClientPlaceholder() {
  const logout = useLogout();
  const projects = useQuery({
    queryKey: qk.projects,
    queryFn: () => api<z.infer<typeof ProjectListResponse>>('/api/projects'),
  });
  return (
    <main style={{ padding: 24 }}>
      <h1>tony · Obras</h1>
      <p>A tela de acompanhamento chega na próxima versão.</p>
      {projects.error && <p role="alert">{projects.error.message}</p>}
      <ul>
        {projects.data?.projects.map((p) => (
          <li key={p.id}>
            {p.code} · {p.name}
          </li>
        ))}
      </ul>
      <Button variant="ghost" onClick={() => logout.mutate()}>
        Sair
      </Button>
    </main>
  );
}
