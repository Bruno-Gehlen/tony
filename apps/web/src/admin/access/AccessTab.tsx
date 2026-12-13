import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrgOut, UserOut } from '@tony/shared';
import { api } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Dialog } from '../../ui/Dialog';
import { useToast } from '../../ui/Toast';
import styles from '../../ui/ui.module.css';
import pageStyles from '../admin.module.css';
import { useProjectContext } from '../projects/ProjectLayout';
import { UserActions } from '../users/UserActions';
import { UserForm, userStatus } from '../users/UserForm';

export function AccessTab() {
  const { project, leaders, accessOrgs } = useProjectContext();
  const qc = useQueryClient();
  const toast = useToast();
  const [confirmClear, setConfirmClear] = useState(false);
  const [inviteOrg, setInviteOrg] = useState<OrgOut | null>(null);

  const orgsQ = useQuery({ queryKey: qk.orgs, queryFn: () => api<{ orgs: OrgOut[] }>('/api/orgs') });
  const usersQ = useQuery({ queryKey: qk.users, queryFn: () => api<{ users: UserOut[] }>('/api/users') });
  const orgs = orgsQ.data?.orgs ?? [];
  const users = usersQ.data?.users ?? [];
  const clientOrgs = orgs.filter((o) => o.kind === 'client');
  const activeLeaders = users.filter((u) => u.role === 'leader' && u.active);

  const accessIds = accessOrgs.map((o) => o.id);
  const leaderIds = leaders.map((l) => l.id);

  const onError = (e: unknown) => toast.show({ text: e instanceof Error ? e.message : 'Erro.', tone: 'error' });
  const afterSave = async () => {
    await qc.invalidateQueries({ queryKey: qk.project(project.id) });
  };
  const saveAccess = useMutation({
    mutationFn: (orgIds: string[]) => api(`/api/projects/${project.id}/access`, { method: 'PUT', body: { orgIds } }),
    onSuccess: afterSave,
    onError,
  });
  const saveLeaders = useMutation({
    mutationFn: (userIds: string[]) => api(`/api/projects/${project.id}/leaders`, { method: 'PUT', body: { userIds } }),
    onSuccess: afterSave,
    onError,
  });

  const toggle = (ids: string[], id: string, on: boolean) => (on ? [...ids, id] : ids.filter((x) => x !== id));

  const toggleOrg = (id: string, on: boolean) => {
    const next = toggle(accessIds, id, on);
    if (next.length === 0) setConfirmClear(true);
    else saveAccess.mutate(next);
  };

  const peopleOrgs = clientOrgs.filter((o) => accessIds.includes(o.id));

  return (
    <div>
      <section>
        <h2>Organizações que veem este projeto</h2>
        {clientOrgs.length === 0 && <p className={pageStyles.muted}>Nenhuma organização cliente cadastrada.</p>}
        <div className={pageStyles.checkList}>
          {clientOrgs.map((o) => (
            <label key={o.id} className={styles.check}>
              <input
                type="checkbox"
                checked={accessIds.includes(o.id)}
                disabled={saveAccess.isPending}
                onChange={(e) => toggleOrg(o.id, e.target.checked)}
              />
              {o.name}
            </label>
          ))}
        </div>
      </section>

      <section className={pageStyles.section}>
        <h2>Líderes de montagem</h2>
        {activeLeaders.length === 0 && <p className={pageStyles.muted}>Nenhum líder ativo cadastrado.</p>}
        <div className={pageStyles.checkList}>
          {activeLeaders.map((u) => (
            <label key={u.id} className={styles.check}>
              <input
                type="checkbox"
                checked={leaderIds.includes(u.id)}
                disabled={saveLeaders.isPending}
                onChange={(e) => saveLeaders.mutate(toggle(leaderIds, u.id, e.target.checked))}
              />
              {u.name}
            </label>
          ))}
        </div>
      </section>

      <section className={pageStyles.section}>
        <h2>Pessoas do cliente</h2>
        {peopleOrgs.length === 0 && <p className={pageStyles.muted}>Nenhuma organização com acesso.</p>}
        {peopleOrgs.map((o) => (
          <div key={o.id} role="group" aria-label={`Pessoas de ${o.name}`} className={pageStyles.section}>
            <div className={pageStyles.pageHead}>
              <h3>{o.name}</h3>
              <Button variant="ghost" onClick={() => setInviteOrg(o)}>
                {`Convidar pessoa · ${o.name}`}
              </Button>
            </div>
            {users
              .filter((u) => u.orgId === o.id)
              .map((u) => (
                <div key={u.id} className={pageStyles.personRow}>
                  <span>
                    {u.name} <span className={pageStyles.muted}>{u.email}</span>
                  </span>
                  <Badge tone={!u.active ? 'bad' : u.hasPassword ? 'ok' : 'warn'}>{userStatus(u)}</Badge>
                  <UserActions user={u} />
                </div>
              ))}
          </div>
        ))}
      </section>

      {confirmClear && (
        <ConfirmDialog
          title="Remover o acesso"
          confirmLabel="Remover acesso"
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => {
            setConfirmClear(false);
            saveAccess.mutate([]);
          }}
        >
          Nenhum cliente vai ver este projeto.
        </ConfirmDialog>
      )}
      {inviteOrg && (
        <Dialog title="Convidar pessoa" onClose={() => setInviteOrg(null)}>
          <UserForm orgs={orgs} fixedOrgId={inviteOrg.id} onDone={() => setInviteOrg(null)} />
        </Dialog>
      )}
    </div>
  );
}
