import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, server } from '../../../test/msw';
import { renderItemsPanel } from '../../../test/panel';
import { adminUser, leaderUser } from '../../../test/fixtures';

const templates = {
  templates: [
    { key: 'equipment', name: 'Equipamento', stages: [{ name: 'Projeto', weight: 10, visual: 'outline', isField: false }, { name: 'Testes', weight: 90, visual: 'assembled', isField: true }] },
    { key: 'civil', name: 'Obra civil', stages: [{ name: 'Fundação', weight: 100, visual: 'outline', isField: true }] },
  ],
};

const apiError = (status: number, code: string, message: string, fields?: Record<string, string>) =>
  HttpResponse.json({ error: { code, message, ...(fields ? { fields } : {}) } }, { status });

describe('Estrutura: zonas e itens', () => {
  it('líder não vê Nova zona, Novo item nem Editar item', async () => {
    renderItemsPanel(leaderUser);
    await screen.findByRole('dialog', { name: 'Cabine de triagem' });
    expect(screen.queryByRole('button', { name: 'Nova zona' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Novo item' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar item' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Excluir item' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar zona/ })).not.toBeInTheDocument();
  });

  it('admin vê os botões e cria uma zona', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    renderItemsPanel(adminUser, { open: false });
    server.use(
      http.post('/api/projects/:id/zones', async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ zone: { id: 'z9' } }, { status: 201 });
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Nova zona' }));
    await user.type(screen.getByLabelText('Código'), 'Z9');
    await user.type(screen.getByLabelText('Nome'), 'Expedição');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(bodies).toEqual([{ code: 'Z9', name: 'Expedição' }]));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('código de zona repetido aparece no campo código', async () => {
    const user = userEvent.setup();
    renderItemsPanel(adminUser, { open: false });
    server.use(http.post('/api/projects/:id/zones', () => apiError(409, 'code_taken', 'Já existe uma zona com este código.')));
    await user.click(await screen.findByRole('button', { name: 'Nova zona' }));
    await user.type(screen.getByLabelText('Código'), 'Z3');
    await user.type(screen.getByLabelText('Nome'), 'Outra');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    const field = await screen.findByLabelText('Código');
    expect(field).toHaveAccessibleDescription('Já existe uma zona com este código.');
  });

  it('excluir zona com itens mostra "Mova ou exclua os itens desta zona antes."', async () => {
    const user = userEvent.setup();
    renderItemsPanel(adminUser, { open: false });
    server.use(http.delete('/api/zones/:id', () => apiError(409, 'zone_not_empty', 'Mova ou exclua os itens desta zona antes.')));
    await user.click(await screen.findByRole('button', { name: 'Excluir zona Z3 · Catação' }));
    await user.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByText('Mova ou exclua os itens desta zona antes.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Excluir zona' })).toBeInTheDocument();
  });

  it('novo item: mostra as etapas do tipo e envia kind, zona e peso padrão 1', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    renderItemsPanel(adminUser, { open: false });
    server.use(
      http.get('/api/stage-templates', () => HttpResponse.json(templates)),
      http.post('/api/projects/:id/items', async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ item: { id: 'i9' } }, { status: 201 });
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Novo item' }));
    const dialog = screen.getByRole('dialog', { name: 'Novo item' });
    expect(await within(dialog).findByText('Projeto · peso 10%')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Peso no projeto')).toHaveValue('1');
    await user.selectOptions(within(dialog).getByLabelText('Tipo'), 'civil');
    expect(within(dialog).getByText('Fundação · peso 100%')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Tag'), 'FD-01');
    await user.type(within(dialog).getByLabelText('Nome'), 'Fundação da cabine');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(bodies).toEqual([{ zoneId: 'zone-z3', tag: 'FD-01', name: 'Fundação da cabine', kind: 'civil', weight: 1 }]));
  });

  it('tag repetida aparece no campo tag', async () => {
    const user = userEvent.setup();
    renderItemsPanel(adminUser, { open: false });
    server.use(
      http.get('/api/stage-templates', () => HttpResponse.json(templates)),
      http.post('/api/projects/:id/items', () => apiError(409, 'tag_taken', 'Já existe um item com esta tag.')),
    );
    await user.click(await screen.findByRole('button', { name: 'Novo item' }));
    const dialog = screen.getByRole('dialog', { name: 'Novo item' });
    await user.type(within(dialog).getByLabelText('Tag'), 'CT-01');
    await user.type(within(dialog).getByLabelText('Nome'), 'Outra cabine');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(await within(dialog).findByLabelText('Tag')).toHaveAccessibleDescription('Já existe um item com esta tag.');
  });

  it('editar item envia zona, tag, nome e peso; excluir item pede confirmação e fecha a gaveta', async () => {
    const user = userEvent.setup();
    const patches: unknown[] = [];
    let deleted = false;
    renderItemsPanel(adminUser);
    server.use(
      http.patch('/api/items/:id', async ({ request }) => {
        patches.push(await request.json());
        return HttpResponse.json({ item: { id: 'x' } });
      }),
      http.delete('/api/items/:id', () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Editar item' }));
    const dialog = screen.getByRole('dialog', { name: 'Editar item' });
    expect(within(dialog).queryByLabelText('Tipo')).not.toBeInTheDocument();
    const weight = within(dialog).getByLabelText('Peso no projeto');
    await user.clear(weight);
    await user.type(weight, '2');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(patches).toEqual([{ zoneId: 'zone-z3', tag: 'CT-01', name: 'Cabine de triagem', weight: 2 }]));

    await user.click(await screen.findByRole('button', { name: 'Excluir item' }));
    expect(screen.getByText('O item e todo o histórico dele saem do projeto.')).toBeInTheDocument();
    expect(deleted).toBe(false);
    await user.click(within(screen.getByRole('dialog', { name: 'Excluir CT-01' })).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(deleted).toBe(true));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cabine de triagem' })).not.toBeInTheDocument());
  });
});
