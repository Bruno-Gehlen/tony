import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { UserOut } from '@tony/shared';
import { api } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { useToast } from '../../ui/Toast';
import styles from '../admin.module.css';

/** Reenviar convite e desativar/reativar; usado na tabela de usuários e na aba Acesso. */
export function UserActions({ user, onEdit }: { user: UserOut; onEdit?: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);

  const fail = (e: unknown) => toast.show({ text: e instanceof Error ? e.message : 'Erro.', tone: 'error' });

  const resend = useMutation({
    mutationFn: () => api(`/api/users/${user.id}/resend-invite`, { method: 'POST' }),
    onSuccess: () => toast.show({ text: 'Convite reenviado.', durationMs: 4000 }),
    onError: fail,
  });
  const setActive = useMutation({
    mutationFn: (active: boolean) => api(`/api/users/${user.id}`, { method: 'PATCH', body: { active } }),
    onSuccess: async () => {
      setConfirming(false);
      await qc.invalidateQueries({ queryKey: qk.users });
    },
    onError: (e) => {
      setConfirming(false);
      fail(e);
    },
  });

  return (
    <span className={styles.rowActions}>
      {onEdit && (
        <Button variant="ghost" aria-label={`Editar ${user.name}`} onClick={onEdit}>
          Editar
        </Button>
      )}
      {user.active && !user.hasPassword && (
        <Button variant="ghost" aria-label={`Reenviar convite para ${user.name}`} disabled={resend.isPending} onClick={() => resend.mutate()}>
          Reenviar convite
        </Button>
      )}
      {user.active ? (
        <Button variant="ghost" aria-label={`Desativar ${user.name}`} onClick={() => setConfirming(true)}>
          Desativar
        </Button>
      ) : (
        <Button variant="ghost" aria-label={`Reativar ${user.name}`} disabled={setActive.isPending} onClick={() => setActive.mutate(true)}>
          Reativar
        </Button>
      )}
      {confirming && (
        <ConfirmDialog
          title={`Desativar ${user.name}`}
          confirmLabel="Desativar"
          onCancel={() => setConfirming(false)}
          onConfirm={() => setActive.mutate(false)}
        >
          A pessoa perde o acesso na hora.
        </ConfirmDialog>
      )}
    </span>
  );
}
