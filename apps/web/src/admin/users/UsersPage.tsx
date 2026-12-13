import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { OrgOut, UserOut } from '@tony/shared';
import { api } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { useIsMobile } from '../../lib/use-media';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { EmptyState } from '../../ui/EmptyState';
import { SelectField } from '../../ui/Field';
import { ROLE_LABEL, UserEditForm, UserForm, userStatus } from './UserForm';
import { UserActions } from './UserActions';
import styles from '../admin.module.css';

export function UsersPage() {
  const isMobile = useIsMobile();
  const [orgFilter, setOrgFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<UserOut | null>(null);

  const orgsQ = useQuery({ queryKey: qk.orgs, queryFn: () => api<{ orgs: OrgOut[] }>('/api/orgs') });
  const usersQ = useQuery({ queryKey: qk.users, queryFn: () => api<{ users: UserOut[] }>('/api/users') });
  const orgs = orgsQ.data?.orgs ?? [];
  const orgName = (id: string) => orgs.find((o) => o.id === id)?.name ?? '—';

  const users = (usersQ.data?.users ?? []).filter(
    (u) => (!orgFilter || u.orgId === orgFilter) && (!roleFilter || u.role === roleFilter),
  );
  const tone = (u: UserOut) => (!u.active ? 'bad' : u.hasPassword ? 'ok' : 'warn');

  return (
    <>
      <div className={styles.pageHead}>
        <h1>Usuários</h1>
        <Button onClick={() => setCreating(true)}>Novo usuário</Button>
      </div>

      <div className={styles.filters}>
        <SelectField label="Filtrar por organização" value={orgFilter} onChange={(e) => setOrgFilter(e.target.value)}>
          <option value="">Todas</option>
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Filtrar por papel" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
          <option value="">Todos</option>
          {Object.entries(ROLE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </SelectField>
      </div>

      {usersQ.isLoading && <p role="status">Carregando…</p>}
      {usersQ.error && <p role="alert">{usersQ.error.message}</p>}
      {usersQ.data && users.length === 0 && <EmptyState text="Nenhum usuário encontrado." />}

      {users.length > 0 &&
        (isMobile ? (
          <div className={styles.cards}>
            {users.map((u) => (
              <div key={u.id} className={styles.cardLink}>
                <span className={styles.cardTop}>
                  <strong>{u.name}</strong>
                  <Badge tone={tone(u)}>{userStatus(u)}</Badge>
                </span>
                <span>{u.email}</span>
                <span className={styles.muted}>{`${orgName(u.orgId)} · ${ROLE_LABEL[u.role]}${u.jobTitle ? ` · ${u.jobTitle}` : ''}`}</span>
                <UserActions user={u} onEdit={() => setEditing(u)} />
              </div>
            ))}
          </div>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Nome</th>
                <th>E-mail</th>
                <th>Organização</th>
                <th>Papel</th>
                <th>Cargo</th>
                <th>Situação</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td>
                  <td>{u.email}</td>
                  <td>{orgName(u.orgId)}</td>
                  <td>{ROLE_LABEL[u.role]}</td>
                  <td>{u.jobTitle ?? '—'}</td>
                  <td>
                    <Badge tone={tone(u)}>{userStatus(u)}</Badge>
                  </td>
                  <td>
                    <UserActions user={u} onEdit={() => setEditing(u)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}

      {creating && (
        <Dialog title="Novo usuário" onClose={() => setCreating(false)}>
          <UserForm orgs={orgs} onDone={() => setCreating(false)} />
        </Dialog>
      )}
      {editing && (
        <Dialog title="Editar usuário" onClose={() => setEditing(null)}>
          <UserEditForm user={editing} onDone={() => setEditing(null)} />
        </Dialog>
      )}
    </>
  );
}
