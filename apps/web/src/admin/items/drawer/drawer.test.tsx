import { describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ItemDetailResponse, OverviewItem, ProjectDetailResponse } from '@tony/shared';
import { renderWithProviders } from '../../../../test/render';
import { http, HttpResponse, server } from '../../../../test/msw';
import { FakeEventSource } from '../../../../test/setup';
import { itemDetailFixture, leaderUser, overviewFixture } from '../../../../test/fixtures';
import { AppRoutes } from '../../../router';

const P = overviewFixture.project.id;
const ITEM = itemDetailFixture.item.id;
const STAGE = 'st-ct-3';

const projectDetail: ProjectDetailResponse = {
  project: {
    id: P,
    code: '0427',
    name: 'UTM Cliente Exemplo',
    city: 'Cidade Exemplo',
    state: 'SP',
    contractDate: '2026-06-02',
    contractDelivery: '2027-03-15',
    status: 'assembly',
    showDemoModel: true,
    signerName: null,
    signerRole: null,
    signerRegistry: null,
  },
  zones: [],
  leaders: [],
  accessOrgs: [],
};

const clone = <T,>(v: T): T => structuredClone(v);

/** Servidor falso com estado: GET do item devolve o que os PATCH gravaram. */
function setup(initial: ItemDetailResponse = itemDetailFixture) {
  const state = { detail: clone(initial), itemGets: 0 };
  const stagePatches: unknown[] = [];
  server.use(
    http.get('/api/auth/me', () => HttpResponse.json({ user: leaderUser })),
    http.get('/api/projects/:id', () => HttpResponse.json(projectDetail)),
    http.get('/api/projects/:id/overview', () => HttpResponse.json(overviewFixture)),
    http.get('/api/projects/:id/photos', () => HttpResponse.json({ photos: [], nextBefore: null })),
    http.get('/api/items/:id', () => {
      state.itemGets += 1;
      return HttpResponse.json(state.detail);
    }),
    http.patch('/api/stages/:id', async ({ request, params }) => {
      const body = (await request.json()) as { percent?: number };
      stagePatches.push(body);
      const stage = state.detail.item.stages.find((s) => s.id === params.id)!;
      if (body.percent !== undefined) stage.percent = body.percent;
      state.detail.item.percent = 80;
      return HttpResponse.json(stageResponse(stage, 80, [{ id: 11, field: 'percent', before: 60, after: stage.percent }]));
    }),
  );
  const view = renderWithProviders(<AppRoutes />, {
    route: `/admin/projetos/${P}/itens?item=${ITEM}`,
    user: leaderUser,
  });
  return { ...view, state, stagePatches };
}

function stageResponse(stage: OverviewItem['stages'][number], itemPercent: number, events: { id: number; field: string; before: unknown; after: unknown }[]) {
  const { isField: _f, visual: _v, ...rest } = stage;
  return {
    stage: { ...rest, itemId: ITEM },
    item: {
      id: ITEM,
      percent: itemPercent,
      plannedPercent: 78,
      currentStage: 3,
      visual: 'assembling',
      forecastEnd: '2027-01-25',
      deviationDays: 5,
      situation: 'attention',
    },
    events,
  };
}

const slider = () => screen.getByRole('slider', { name: 'Progresso de Montagem em campo' });
const numberField = () => screen.getByRole('spinbutton', { name: 'Progresso de Montagem em campo (número)' });
const drawer = () => screen.getByRole('dialog', { name: 'Cabine de triagem' });

async function openDrawer() {
  await screen.findByRole('slider', { name: 'Progresso de Montagem em campo' });
}

describe('Gaveta do item', () => {
  it('mostra zona · tag, nome, total, etapas com peso e o planejado da última etapa', async () => {
    setup();
    await openDrawer();
    const d = drawer();
    expect(within(d).getByText('Z3 · Catação · CT-01')).toBeInTheDocument();
    expect(within(d).getByLabelText('Total do item')).toHaveTextContent('74%');
    expect(within(d).getByText('peso 40%')).toBeInTheDocument();
    expect(within(d).getAllByText('concluída')).toHaveLength(3);
    expect(within(d).getByText('Planejado: 20/01/2027')).toBeInTheDocument();
    expect(slider()).toHaveValue('60');
    expect(slider()).toHaveAttribute('step', '5');
    expect(screen.getByLabelText('Previsão de término · Montagem em campo')).toHaveValue('2027-01-18');
  });

  it('mexer o % para 75 envia um PATCH após 800 ms e o total vira o item.percent da resposta', async () => {
    const { stagePatches } = setup();
    await openDrawer();
    const t0 = Date.now();
    let sentAt = 0;
    server.use(
      http.patch('/api/stages/:id', async ({ request }) => {
        sentAt = Date.now();
        stagePatches.push(await request.json());
        return HttpResponse.json(stageResponse({ ...itemDetailFixture.item.stages[3]!, percent: 75 }, 80, [{ id: 11, field: 'percent', before: 60, after: 75 }]));
      }),
    );
    fireEvent.change(slider(), { target: { value: '75' } });
    expect(numberField()).toHaveValue(75);
    expect(screen.getByText('Salvando…')).toBeInTheDocument();
    expect(stagePatches).toEqual([]);

    await waitFor(() => expect(stagePatches).toEqual([{ percent: 75 }]), { timeout: 2000 });
    expect(sentAt - t0).toBeGreaterThanOrEqual(790);
    await waitFor(() => expect(within(drawer()).getByLabelText('Total do item')).toHaveTextContent('80%'));
    expect(within(drawer()).getByText('Salvo')).toBeInTheDocument();
  });

  it('digitar 73 no campo envia percent 73', async () => {
    const user = userEvent.setup();
    const { stagePatches } = setup();
    await openDrawer();
    await user.clear(numberField());
    await user.type(numberField(), '73');
    expect(slider()).toHaveValue('73');
    await waitFor(() => expect(stagePatches).toEqual([{ percent: 73 }]), { timeout: 2000 });
  });

  it('chegar dado do servidor com % antigo não sobrescreve a etapa com edição pendente', async () => {
    const { state, stagePatches } = setup();
    await openDrawer();
    fireEvent.change(slider(), { target: { value: '75' } });

    // Outra mudança (ainda com 60 nesta etapa) chega pelo tempo real antes do salvamento.
    const before = state.itemGets;
    FakeEventSource.last.emit('change', { type: 'item', itemId: ITEM });
    await waitFor(() => expect(state.itemGets).toBeGreaterThan(before));
    await new Promise((r) => setTimeout(r, 50));
    expect(slider()).toHaveValue('75');
    expect(numberField()).toHaveValue(75);

    await waitFor(() => expect(stagePatches).toEqual([{ percent: 75 }]), { timeout: 2000 });
    // O eco do próprio salvamento traz 75: a tela continua em 75.
    FakeEventSource.last.emit('change', { type: 'item', itemId: ITEM });
    await waitFor(() => expect(within(drawer()).getByText('Salvo')).toBeInTheDocument());
    expect(slider()).toHaveValue('75');
  });

  it('sem edição pendente, a etapa adota o valor novo do servidor', async () => {
    const { state } = setup();
    await openDrawer();
    state.detail.item.stages[3]!.percent = 65;
    FakeEventSource.last.emit('change', { type: 'item', itemId: ITEM });
    await waitFor(() => expect(slider()).toHaveValue('65'));
  });

  it('falha ao recarregar o item mantém a gaveta com o conteúdo e mostra o aviso', async () => {
    const { state } = setup();
    await openDrawer();
    const before = state.itemGets;
    server.use(
      http.get('/api/items/:id', () => {
        state.itemGets += 1;
        return HttpResponse.error();
      }),
    );
    FakeEventSource.last.emit('change', { type: 'item', itemId: ITEM });
    await waitFor(() => expect(state.itemGets).toBeGreaterThan(before));
    expect(await within(drawer()).findByText('Sem conexão — dados podem estar desatualizados')).toBeInTheDocument();
    expect(slider()).toHaveValue('60');
    expect(within(drawer()).getByLabelText('Total do item')).toHaveTextContent('74%');
  });

  it('dado velho que chega depois de um salvamento não volta o valor', async () => {
    const { state, stagePatches } = setup();
    await openDrawer();
    // Uma atualização pelo tempo real sai com o 60 de antes e demora a voltar.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let slow = true;
    server.use(
      http.get('/api/items/:id', async () => {
        state.itemGets += 1;
        const snapshot = clone(state.detail);
        if (slow) {
          slow = false;
          await gate;
        }
        return HttpResponse.json(snapshot);
      }),
    );
    const before = state.itemGets;
    FakeEventSource.last.emit('change', { type: 'item', itemId: ITEM });
    await waitFor(() => expect(state.itemGets).toBe(before + 1));

    fireEvent.change(slider(), { target: { value: '75' } });
    await waitFor(() => expect(stagePatches).toEqual([{ percent: 75 }]), { timeout: 2000 });
    await waitFor(() => expect(within(drawer()).getByText('Salvo')).toBeInTheDocument());
    release();
    await new Promise((r) => setTimeout(r, 100));
    expect(slider()).toHaveValue('75');
  });

  it('falha de rede mostra "Não salvo · Tentar de novo" e tentar de novo reenvia 75', async () => {
    const user = userEvent.setup();
    const { state, stagePatches } = setup();
    await openDrawer();
    let fail = true;
    server.use(
      http.patch('/api/stages/:id', async ({ request }) => {
        stagePatches.push(await request.json());
        if (fail) return HttpResponse.error();
        state.detail.item.stages[3]!.percent = 75;
        return HttpResponse.json(stageResponse({ ...itemDetailFixture.item.stages[3]!, percent: 75 }, 80, []));
      }),
    );
    fireEvent.change(slider(), { target: { value: '75' } });
    const retry = await screen.findByRole('button', { name: 'Não salvo · Tentar de novo' }, { timeout: 2000 });
    expect(retry).toHaveAttribute('title', 'Sem conexão. Verifique a internet e tente de novo.');
    expect(slider()).toHaveValue('75');

    fail = false;
    await user.click(retry);
    await waitFor(() => expect(within(drawer()).getByText('Salvo')).toBeInTheDocument());
    expect(stagePatches).toEqual([{ percent: 75 }, { percent: 75 }]);
    expect(slider()).toHaveValue('75');
  });

  it('fechar a gaveta com edição pendente salva antes de fechar', async () => {
    const user = userEvent.setup();
    const { stagePatches } = setup();
    await openDrawer();
    let openWhenSent: boolean | null = null;
    server.use(
      http.patch('/api/stages/:id', async ({ request }) => {
        openWhenSent = screen.queryByRole('dialog', { name: 'Cabine de triagem' }) !== null;
        stagePatches.push(await request.json());
        return HttpResponse.json(stageResponse({ ...itemDetailFixture.item.stages[3]!, percent: 75 }, 80, []));
      }),
    );
    fireEvent.change(slider(), { target: { value: '75' } });
    await user.click(within(drawer()).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cabine de triagem' })).not.toBeInTheDocument());
    expect(stagePatches).toEqual([{ percent: 75 }]);
    expect(openWhenSent).toBe(true);
  });

  it('fechar com salvamento falhando mantém a gaveta aberta com o erro', async () => {
    const user = userEvent.setup();
    setup();
    await openDrawer();
    server.use(http.patch('/api/stages/:id', () => HttpResponse.error()));
    fireEvent.change(slider(), { target: { value: '75' } });
    await user.click(within(drawer()).getByRole('button', { name: 'Fechar' }));
    expect(await screen.findByRole('button', { name: 'Não salvo · Tentar de novo' })).toBeInTheDocument();
    expect(drawer()).toBeInTheDocument();
  });

  it('Desfazer chama undo dos eventos em ordem inversa', async () => {
    const user = userEvent.setup();
    setup();
    await openDrawer();
    const undone: string[] = [];
    server.use(
      http.patch('/api/stages/:id', () =>
        HttpResponse.json(
          stageResponse({ ...itemDetailFixture.item.stages[3]!, percent: 100 }, 80, [
            { id: 11, field: 'percent', before: 60, after: 100 },
            { id: 12, field: 'actualEnd', before: null, after: '2026-12-13' },
          ]),
        ),
      ),
      http.post('/api/events/:id/undo', ({ params }) => {
        undone.push(String(params.id));
        return HttpResponse.json({ events: [] });
      }),
    );
    fireEvent.change(slider(), { target: { value: '100' } });
    const undo = await screen.findByRole('button', { name: 'Desfazer' }, { timeout: 2000 });
    expect(screen.getAllByText('Salvo').length).toBeGreaterThan(0);
    await user.click(undo);
    await waitFor(() => expect(undone).toEqual(['12', '11']));
  });

  it('Desfazer com 409 conflict mostra a mensagem da API', async () => {
    const user = userEvent.setup();
    const { state } = setup();
    await openDrawer();
    server.use(
      http.post('/api/events/:id/undo', () =>
        HttpResponse.json(
          { error: { code: 'conflict', message: 'Este registro já foi alterado por outra pessoa. Use o histórico para restaurar.' } },
          { status: 409 },
        ),
      ),
    );
    fireEvent.change(slider(), { target: { value: '75' } });
    const undo = await screen.findByRole('button', { name: 'Desfazer' }, { timeout: 2000 });
    const gets = state.itemGets;
    await user.click(undo);
    expect(
      await screen.findByText('Este registro já foi alterado por outra pessoa. Use o histórico para restaurar.'),
    ).toBeInTheDocument();
    // A tela não muda por conta própria.
    expect(slider()).toHaveValue('75');
    expect(state.itemGets).toBe(gets);
  });

  it('marcar tarefa envia done:true no ato e ela vai para Já feito', async () => {
    const user = userEvent.setup();
    const { state } = setup();
    await openDrawer();
    let body: unknown;
    server.use(
      http.patch('/api/tasks/:id', async ({ request, params }) => {
        body = await request.json();
        const t = state.detail.tasks.todo.find((x) => x.id === params.id)!;
        state.detail.tasks.todo = state.detail.tasks.todo.filter((x) => x.id !== params.id);
        state.detail.tasks.done.unshift({ ...t, doneAt: '2026-12-13T15:00:00.000Z', doneBy: { name: 'Líder Demo' } });
        return HttpResponse.json({
          task: { id: t.id, itemId: ITEM, text: t.text, done: true, doneAt: '2026-12-13T15:00:00.000Z', position: 3 },
          events: [{ id: 21, field: 'done', before: false, after: true }],
        });
      }),
    );
    const todo = screen.getByRole('region', { name: 'O que falta · marque quando concluir' });
    await user.click(within(todo).getByRole('checkbox', { name: 'Concluir: Escada de acesso' }));
    expect(body).toEqual({ done: true });
    const done = screen.getByRole('region', { name: 'Já feito' });
    await waitFor(() => expect(within(done).getByText('Escada de acesso')).toBeInTheDocument());
    expect(within(done).getAllByText('por Líder Demo · 13/12/2026').length).toBeGreaterThan(0);
    expect(within(todo).queryByRole('checkbox', { name: 'Concluir: Escada de acesso' })).not.toBeInTheDocument();
  });

  it('espaço no fim do texto da tarefa sobrevive ao eco do servidor', async () => {
    const user = userEvent.setup();
    const { state } = setup();
    await openDrawer();
    const patches: unknown[] = [];
    server.use(
      http.patch('/api/tasks/:id', async ({ request, params }) => {
        const body = (await request.json()) as { text: string };
        patches.push(body);
        const t = state.detail.tasks.todo.find((x) => x.id === params.id)!;
        t.text = body.text;
        return HttpResponse.json({ task: { id: t.id, itemId: ITEM, text: t.text, done: false, doneAt: null, position: 3 }, events: [] });
      }),
    );
    const field = screen.getByRole('textbox', { name: 'Texto da tarefa: Escada de acesso' });
    await user.type(field, ' ');
    await waitFor(() => expect(patches).toEqual([{ text: 'Escada de acesso' }]), { timeout: 2000 });
    const gets = state.itemGets;
    FakeEventSource.last.emit('change', { type: 'item', itemId: ITEM });
    await waitFor(() => expect(state.itemGets).toBeGreaterThan(gets));
    await new Promise((r) => setTimeout(r, 50));
    expect(field).toHaveValue('Escada de acesso ');
    // Fora do campo também: o servidor tem o mesmo texto sem o espaço.
    await user.tab();
    FakeEventSource.last.emit('change', { type: 'item', itemId: ITEM });
    await new Promise((r) => setTimeout(r, 50));
    expect(field).toHaveValue('Escada de acesso ');
    await user.type(field, 'x');
    expect(field).toHaveValue('Escada de acesso x');
  });

  it('a caixa de marcar tarefa fica dentro de um rótulo de toque (≥ 44 px)', async () => {
    setup();
    await openDrawer();
    const box = screen.getByRole('checkbox', { name: 'Concluir: Escada de acesso' });
    expect(box.closest('label')).not.toBeNull();
    const reopen = screen.getByRole('checkbox', { name: 'Reabrir: Esteira de catação posicionada' });
    expect(reopen.closest('label')).not.toBeNull();
  });

  it('Enter em Nova tarefa cria a tarefa', async () => {
    const user = userEvent.setup();
    setup();
    await openDrawer();
    let body: unknown;
    server.use(
      http.post('/api/items/:id/tasks', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          { task: { id: 'tk-9', itemId: ITEM, text: 'Pintura', done: false, doneAt: null, position: 9 }, events: [] },
          { status: 201 },
        );
      }),
    );
    const input = screen.getByRole('textbox', { name: 'Nova tarefa' });
    await user.type(input, 'Pintura{Enter}');
    await waitFor(() => expect(body).toEqual({ text: 'Pintura' }));
    await waitFor(() => expect(input).toHaveValue(''));
  });

  it('nota interna tem o rótulo "Nota interna · o cliente não vê"', async () => {
    const user = userEvent.setup();
    setup({
      ...itemDetailFixture,
      notes: [
        { id: 'n1', text: 'Falta parafuso M16.', visibility: 'internal', author: { name: 'Líder Demo' }, createdAt: '2026-12-12T12:00:00.000Z' },
        { id: 'n2', text: 'Estrutura liberada.', visibility: 'client', author: { name: 'Líder Demo' }, createdAt: '2026-12-13T12:00:00.000Z' },
      ],
    });
    await openDrawer();
    const field = screen.getByRole('textbox', { name: 'Nota interna · o cliente não vê' });
    expect(field.closest('[data-internal]')).not.toBeNull();

    const list = screen.getByRole('list', { name: 'Notas do item' });
    const items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Estrutura liberada.');
    expect(items[1]).toHaveTextContent('Falta parafuso M16.');
    expect(items[1]).toHaveTextContent('Nota interna · o cliente não vê');
    expect(items[0]).not.toHaveTextContent('Nota interna');

    let body: unknown;
    server.use(
      http.post('/api/items/:id/notes', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          {
            note: { id: 'n3', itemId: ITEM, text: 'Pedido feito.', visibility: 'internal', authorId: 'u-lider', createdAt: '2026-12-13T15:00:00.000Z' },
            events: [],
          },
          { status: 201 },
        );
      }),
    );
    await user.type(field, 'Pedido feito.');
    const section = field.closest('[data-internal]') as HTMLElement;
    await user.click(within(section).getByRole('button', { name: 'Publicar nota' }));
    await waitFor(() => expect(body).toEqual({ text: 'Pedido feito.', visibility: 'internal' }));
  });
});
