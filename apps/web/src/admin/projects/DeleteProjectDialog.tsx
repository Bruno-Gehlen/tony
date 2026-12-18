import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ProjectOut } from '@tony/shared';
import { api } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { useToast } from '../../ui/Toast';
import ui from '../../ui/ui.module.css';

interface Props {
  project: ProjectOut;
  onClose(): void;
}

/** Exclusão definitiva: só libera o botão depois que o administrador digita o código do projeto. */
export function DeleteProjectDialog({ project, onClose }: Props) {
  const [typed, setTyped] = useState('');
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const del = useMutation({
    mutationFn: () => api<void>(`/api/projects/${project.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      qc.removeQueries({ queryKey: qk.project(project.id) });
      await qc.invalidateQueries({ queryKey: qk.projects });
      toast.show({ text: `Projeto ${project.code} excluído.`, durationMs: 5000 });
      navigate('/admin/projetos', { replace: true });
    },
  });
  const matches = typed.trim().toUpperCase() === project.code.toUpperCase();
  return (
    <Dialog title="Excluir projeto" onClose={onClose}>
      <p>
        {`Isto apaga o projeto ${project.code} · ${project.name} de vez: zonas, itens, planejamento, histórico, marcos, fotos, documentos e o acesso dos clientes. Não dá para desfazer.`}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (matches && !del.isPending) del.mutate();
        }}
      >
        <Field
          label={`Para confirmar, digite o código do projeto (${project.code})`}
          value={typed}
          autoComplete="off"
          onChange={(e) => setTyped(e.target.value)}
          error={del.error ? del.error.message : undefined}
        />
        <div className={ui.actions}>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={!matches || del.isPending}>
            {del.isPending ? 'Excluindo…' : 'Excluir projeto'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
