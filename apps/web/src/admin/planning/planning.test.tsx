import { File as NodeFile } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BaselineResponse, PlanningItem, PlanningResponse } from '@tony/shared';
import { renderWithDataRouter } from '../../../test/render';
import { http, HttpResponse, server } from '../../../test/msw';
import { adminUser } from '../../../test/fixtures';
import { P, projectDetail } from '../../../test/panel';
import { qk } from '../../lib/query-keys';

const names = ['Projeto', 'Fabricação', 'Transporte', 'Montagem em campo', 'Testes'];
const weights = [10, 35, 5, 40, 10];

function item(id: string, tag: string, zoneCode: string, stageNames = names, w = weights): PlanningItem {
  return {
    itemId: id,
    tag,
    name: `Nome ${tag}`,
    zoneCode,
    weight: 1,
    stages: stageNames.map((name, position) => ({
      stageId: `${id}-s${position}`,
      name,
      position,
      weight: w[position]!,
      plannedStart: '2026-10-01',
      plannedEnd: '2026-10-30',
    })),
  };
}

const planning: PlanningResponse = {
  contractDelivery: '2027-03-15',
  items: [
    item('a', 'CT-01', 'Z3'),
    item('b', 'CT-02', 'Z3'),
    item('c', 'CV-01', 'Z3', ['Fundação', 'Estrutura'], [40, 60]),
  ],
};

function setup(initial: PlanningResponse = planning, baseline: BaselineResponse = { months: [] }) {
  let data = initial;
  const puts: { items: { itemId: string; stages: PlanningItem['stages'] }[] }[] = [];
  server.use(
    http.get('/api/auth/me', () => HttpResponse.json({ user: adminUser })),
    http.get('/api/projects/:id', () => HttpResponse.json(projectDetail)),
    http.get('/api/projects/:id/planning', () => HttpResponse.json(data)),
    http.get('/api/projects/:id/baseline', () => HttpResponse.json(baseline)),
    http.put('/api/projects/:id/planning', async ({ request }) => {
      const put = (await request.json()) as (typeof puts)[number];
      puts.push(put);
      data = {
        ...data,
        items: data.items.map((i) => {
          const changed = put.items.find((c) => c.itemId === i.itemId);
          return changed ? { ...i, stages: i.stages.map((s, n) => ({ ...s, ...changed.stages[n] })) } : i;
        }),
      };
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return { ...renderWithDataRouter({ route: `/admin/projetos/${P}/planejamento`, user: adminUser }), puts };
}

const saveButton = () => screen.getByRole('button', { name: 'Salvar planejamento' });

describe('Planejamento', () => {
  it('agrupa itens com etapas diferentes em blocos separados', async () => {
    setup();
    await screen.findByLabelText('CT-01 · Fabricação · peso');
    expect(screen.getAllByRole('table')).toHaveLength(2);
    expect(screen.getByLabelText('CV-01 · Estrutura · peso')).toBeInTheDocument();
  });

  it('Salvar fica desabilitado com erro e mostra a lista de erros', async () => {
    setup();
    expect(await screen.findByLabelText('CT-01 · Fabricação · peso')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText('CT-01 · Fabricação · peso'), { target: { value: '30' } });
    expect(await screen.findByText('CT-01: os pesos das etapas somam 95, precisam somar 100.')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    expect(screen.getByLabelText('CT-01 · Fabricação · peso')).toBeInvalid();
    expect(screen.getByLabelText('CT-02 · Fabricação · peso')).toBeValid();
  });

  it('salvar envia PUT e limpa o estado sujo', async () => {
    const user = userEvent.setup();
    const { puts } = setup();
    fireEvent.change(await screen.findByLabelText('CT-02 · Projeto · fim'), { target: { value: '2026-10-20' } });
    await waitFor(() => expect(saveButton()).toBeEnabled());
    await user.click(saveButton());
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]!.items.map((i) => i.itemId)).toEqual(['b']);
    await waitFor(() => expect(saveButton()).toBeDisabled());
    expect(screen.getByLabelText('CT-02 · Projeto · fim')).toHaveValue('2026-10-20');
  });

  it('erro 400 do servidor aparece na lista de erros', async () => {
    const user = userEvent.setup();
    setup();
    server.use(
      http.put('/api/projects/:id/planning', () =>
        HttpResponse.json(
          { error: { code: 'validation', message: 'Revise o planejamento.', fields: { 'items.0': 'CT-01: peso inválido.' } } },
          { status: 400 },
        ),
      ),
    );
    fireEvent.change(await screen.findByLabelText('CT-02 · Projeto · fim'), { target: { value: '2026-10-20' } });
    await user.click(saveButton());
    expect(await screen.findByText('Revise o planejamento.')).toBeInTheDocument();
    expect(screen.getByText('CT-01: peso inválido.')).toBeInTheDocument();
  });

  it('trocar de aba com mudanças pede confirmação', async () => {
    const user = userEvent.setup();
    setup();
    fireEvent.change(await screen.findByLabelText('CT-02 · Projeto · fim'), { target: { value: '2026-10-20' } });
    await user.click(screen.getByRole('link', { name: 'Marcos' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Há alterações não salvas no planejamento. Sair mesmo assim?')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Ficar' }));
    expect(screen.getByLabelText('CT-02 · Projeto · fim')).toHaveValue('2026-10-20');
    await user.click(screen.getByRole('link', { name: 'Marcos' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sair mesmo assim' }));
    expect(await screen.findByRole('heading', { name: 'Marcos' })).toBeInTheDocument();
  });

  it('falha ao recarregar mantém o rascunho na tela, com aviso', async () => {
    const { queryClient } = setup();
    fireEvent.change(await screen.findByLabelText('CT-02 · Projeto · fim'), { target: { value: '2026-10-20' } });
    server.use(http.get('/api/projects/:id/planning', () => HttpResponse.error()));
    await act(() => queryClient.refetchQueries({ queryKey: qk.planning(P) }));
    expect(await screen.findByText('Sem conexão — dados podem estar desatualizados')).toBeInTheDocument();
    expect(screen.getByLabelText('CT-02 · Projeto · fim')).toHaveValue('2026-10-20');
    expect(saveButton()).toBeEnabled();
  });

  it('falha ao recarregar o projeto mantém as abas; 404 depois mostra "Projeto não encontrado."', async () => {
    const { queryClient } = setup();
    await screen.findByLabelText('CT-02 · Projeto · fim');
    server.use(http.get('/api/projects/:id', () => HttpResponse.error()));
    await act(() => queryClient.refetchQueries({ queryKey: qk.project(P), exact: true }));
    expect(await screen.findByText('Sem conexão — dados podem estar desatualizados')).toBeInTheDocument();
    expect(screen.getByLabelText('CT-02 · Projeto · fim')).toBeInTheDocument();

    server.use(http.get('/api/projects/:id', () => HttpResponse.json({ error: { code: 'not_found', message: 'Não encontrado.' } }, { status: 404 })));
    await act(() => queryClient.refetchQueries({ queryKey: qk.project(P), exact: true }));
    expect(await screen.findByText('Projeto não encontrado.')).toBeInTheDocument();
  });

  it('sem mudanças, trocar de aba não pergunta nada', async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByLabelText('CT-02 · Projeto · fim');
    await user.click(screen.getByRole('link', { name: 'Marcos' }));
    expect(await screen.findByRole('heading', { name: 'Marcos' })).toBeInTheDocument();
  });

  it('Preencher por zona aplica a janela aos itens da zona', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: 'Preencher por zona' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Início'), { target: { value: '2027-01-01' } });
    fireEvent.change(within(dialog).getByLabelText('Fim'), { target: { value: '2027-01-10' } });
    await user.selectOptions(within(dialog).getByLabelText('Etapa'), 'Fabricação');
    await user.click(within(dialog).getByLabelText('Em sequência, um item após o outro'));
    await user.click(within(dialog).getByRole('button', { name: 'Aplicar' }));
    expect(screen.getByLabelText('CT-01 · Fabricação · início')).toHaveValue('2027-01-01');
    expect(screen.getByLabelText('CT-01 · Fabricação · fim')).toHaveValue('2027-01-05');
    expect(screen.getByLabelText('CT-02 · Fabricação · início')).toHaveValue('2027-01-06');
    expect(screen.getByLabelText('CT-02 · Fabricação · fim')).toHaveValue('2027-01-10');
  });

  describe('importação', () => {
    // Vitest 5 + jsdom 31 não consegue ler os bytes de um File do jsdom dentro do fetch; um File do Node contorna isso.
    const file = () => new NodeFile(['x'], 'plan.xlsx', { type: 'application/octet-stream' }) as unknown as File;
    const changes = [{ tag: 'CT-01', stage: 'Fabricação', field: 'plannedEnd', before: '2026-10-30', after: '2026-11-15' }];

    it('importar mostra as mudanças e Aplicar reenvia com apply=1', async () => {
      const user = userEvent.setup();
      const calls: string[] = [];
      server.use(
        http.post('/api/projects/:id/planning/import', async ({ request }) => {
          calls.push(new URL(request.url).searchParams.get('apply') ?? '');
          const form = await request.formData();
          expect(form.has('file')).toBe(true);
          return HttpResponse.json({ changes, errors: [] });
        }),
      );
      setup();
      await screen.findByLabelText('CT-01 · Fabricação · peso');
      await user.upload(screen.getByLabelText('Arquivo da planilha'), file());
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('CT-01')).toBeInTheDocument();
      expect(within(dialog).getByText('30/10/2026 → 15/11/2026')).toBeInTheDocument();
      expect(calls).toEqual(['0']);
      await user.click(within(dialog).getByRole('button', { name: 'Aplicar' }));
      await waitFor(() => expect(calls).toEqual(['0', '1']));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('importar com erros mostra as linhas e não oferece Aplicar', async () => {
      const user = userEvent.setup();
      server.use(
        http.post('/api/projects/:id/planning/import', () =>
          HttpResponse.json(
            {
              error: { code: 'invalid_file', message: 'A planilha tem linhas com problema. Nada foi gravado.' },
              changes: [],
              errors: [{ row: 4, message: 'Tag desconhecida.' }],
            },
            { status: 400 },
          ),
        ),
      );
      setup();
      await screen.findByLabelText('CT-01 · Fabricação · peso');
      await user.upload(screen.getByLabelText('Arquivo da planilha'), file());
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('linha 4: Tag desconhecida.')).toBeInTheDocument();
      expect(within(dialog).getByText('Nada foi gravado.')).toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: 'Aplicar' })).not.toBeInTheDocument();
    });

    it('arquivo grande demais mostra a mensagem da API', async () => {
      const user = userEvent.setup();
      server.use(
        http.post('/api/projects/:id/planning/import', () =>
          HttpResponse.json({ error: { code: 'too_large', message: 'Arquivo maior que 5 MB.' } }, { status: 413 }),
        ),
      );
      setup();
      await screen.findByLabelText('CT-01 · Fabricação · peso');
      await user.upload(screen.getByLabelText('Arquivo da planilha'), file());
      expect(await screen.findByText('Arquivo maior que 5 MB.')).toBeInTheDocument();
    });

    it('com a grade suja pede para salvar ou descartar antes', async () => {
      const user = userEvent.setup();
      setup();
      fireEvent.change(await screen.findByLabelText('CT-02 · Projeto · fim'), { target: { value: '2026-10-20' } });
      await user.click(screen.getByRole('button', { name: 'Importar planilha' }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText(/Salve o planejamento ou descarte/)).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Descartar alterações' }));
      expect(screen.getByLabelText('CT-02 · Projeto · fim')).toHaveValue('2026-10-30');
    });
  });

  describe('histórico anterior à plataforma', () => {
    it('carrega os meses já salvos e salva a lista inteira (sem apagar os anteriores)', async () => {
      const user = userEvent.setup();
      let body: unknown;
      server.use(
        http.put('/api/projects/:id/baseline', async ({ request }) => {
          body = await request.json();
          return new HttpResponse(null, { status: 204 });
        }),
      );
      setup(planning, { months: [{ month: '2026-07', percent: 10 }, { month: '2026-08', percent: 22.5 }] });
      expect(await screen.findByLabelText('Mês 1')).toHaveValue('2026-07');
      expect(screen.getByLabelText('% realizado do mês 2')).toHaveValue(22.5);
      await user.click(screen.getByRole('button', { name: 'Adicionar mês' }));
      fireEvent.change(screen.getByLabelText('Mês 3'), { target: { value: '2026-09' } });
      fireEvent.change(screen.getByLabelText('% realizado do mês 3'), { target: { value: '35' } });
      await user.click(screen.getByRole('button', { name: 'Salvar histórico' }));
      await waitFor(() =>
        expect(body).toEqual({
          months: [
            { month: '2026-07', percent: 10 },
            { month: '2026-08', percent: 22.5 },
            { month: '2026-09', percent: 35 },
          ],
        }),
      );
    });

    it('remover todos os meses e salvar pede confirmação e envia lista vazia', async () => {
      const user = userEvent.setup();
      const bodies: unknown[] = [];
      server.use(
        http.put('/api/projects/:id/baseline', async ({ request }) => {
          bodies.push(await request.json());
          return new HttpResponse(null, { status: 204 });
        }),
      );
      setup(planning, { months: [{ month: '2026-07', percent: 10 }] });
      await screen.findByLabelText('Mês 1');
      await user.click(screen.getByRole('button', { name: 'Remover mês 1' }));
      await user.click(screen.getByRole('button', { name: 'Salvar histórico' }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('Apagar todo o histórico informado?')).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
      expect(bodies).toEqual([]);
      await user.click(screen.getByRole('button', { name: 'Salvar histórico' }));
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Apagar' }));
      await waitFor(() => expect(bodies).toEqual([{ months: [] }]));
    });

    it('adiciona meses e salva com PUT baseline', async () => {
      const user = userEvent.setup();
      let body: unknown;
      server.use(
        http.put('/api/projects/:id/baseline', async ({ request }) => {
          body = await request.json();
          return new HttpResponse(null, { status: 204 });
        }),
      );
      setup();
      await screen.findByLabelText('CT-01 · Fabricação · peso');
      expect(screen.getByText(/Para obras que entraram já em andamento/)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Adicionar mês' }));
      fireEvent.change(screen.getByLabelText('Mês 1'), { target: { value: '2026-09' } });
      fireEvent.change(screen.getByLabelText('% realizado do mês 1'), { target: { value: '35' } });
      await user.click(screen.getByRole('button', { name: 'Salvar histórico' }));
      await waitFor(() => expect(body).toEqual({ months: [{ month: '2026-09', percent: 35 }] }));
    });
  });
});
