import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, server } from '../../../../test/msw';
import { ITEM, P, renderItemsPanel } from '../../../../test/panel';
import { adminUser, itemDetailFixture, leaderUser } from '../../../../test/fixtures';

vi.mock('../../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/api')>()),
  uploadToStorage: vi.fn(),
}));
import { uploadToStorage } from '../../../lib/api';

const stage = itemDetailFixture.item.stages.find((s) => s.id === 'st-ct-3')!;
const stageOk = (percent: number) => {
  const { isField: _f, visual: _v, ...rest } = stage;
  return {
    stage: { ...rest, percent, itemId: ITEM },
    item: { id: ITEM, percent: 80, plannedPercent: 78, currentStage: 3, visual: 'assembling', forecastEnd: '2027-01-25', deviationDays: 5, situation: 'attention' },
    events: [],
  };
};

const slider = () => screen.getByRole('slider', { name: 'Progresso de Montagem em campo' });
const drawer = () => screen.queryByRole('dialog', { name: 'Cabine de triagem' });

/** Abre a lista e depois o item (duas entradas no histórico: "voltar" fecha a gaveta). */
async function openFromList(user = leaderUser) {
  const view = renderItemsPanel(user, { open: false });
  const row = await screen.findByRole('row', { name: /CT-01/ });
  row.focus();
  await userEvent.setup().keyboard('{Enter}');
  await screen.findByRole('slider', { name: 'Progresso de Montagem em campo' });
  return view;
}

const loc = (router: { state: { location: { pathname: string; search: string } } }) =>
  router.state.location.pathname + router.state.location.search;

describe('Sair da gaveta por outro caminho que não "Fechar"', () => {
  beforeEach(() => {
    vi.mocked(uploadToStorage).mockReset().mockResolvedValue(undefined);
  });

  it('voltar do navegador com edição pendente salva antes de sair', async () => {
    const { router } = await openFromList();
    const sent: { body: unknown; open: boolean }[] = [];
    server.use(
      http.patch('/api/stages/:id', async ({ request }) => {
        sent.push({ body: await request.json(), open: drawer() !== null });
        return HttpResponse.json(stageOk(75));
      }),
    );
    fireEvent.change(slider(), { target: { value: '75' } });
    await act(() => router.navigate(-1));
    await waitFor(() => expect(drawer()).not.toBeInTheDocument());
    expect(sent).toEqual([{ body: { percent: 75 }, open: true }]);
    expect(loc(router)).toBe(`/admin/projetos/${P}/itens`);
  });

  it('voltar com salvamento falhando (rede) mantém a gaveta aberta com o erro', async () => {
    const { router } = await openFromList();
    server.use(http.patch('/api/stages/:id', () => HttpResponse.error()));
    fireEvent.change(slider(), { target: { value: '75' } });
    expect(await screen.findByRole('button', { name: 'Não salvo · Tentar de novo' }, { timeout: 2000 })).toBeInTheDocument();
    await act(() => router.navigate(-1));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(drawer()).toBeInTheDocument();
    expect(loc(router)).toBe(`/admin/projetos/${P}/itens?item=${ITEM}`);
    expect(slider()).toHaveValue('75');
    // Falha de rede passa tentando de novo: não oferece descartar.
    expect(screen.queryByRole('button', { name: 'Descartar e fechar' })).not.toBeInTheDocument();
  });

  it('ir para outra aba com erro 4xx oferece "Descartar e fechar", que segue para a aba', async () => {
    const user = userEvent.setup();
    const { router } = await openFromList();
    server.use(
      http.patch('/api/stages/:id', () =>
        HttpResponse.json({ error: { code: 'validation', message: 'Valor inválido.' } }, { status: 400 }),
      ),
    );
    fireEvent.change(slider(), { target: { value: '75' } });
    await screen.findByRole('button', { name: 'Não salvo · Tentar de novo' }, { timeout: 2000 });
    await user.click(screen.getByRole('link', { name: 'Marcos' }));
    expect(await screen.findByText('Não foi possível salvar: Valor inválido.')).toBeInTheDocument();
    expect(drawer()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Descartar e fechar' }));
    await waitFor(() => expect(loc(router)).toBe(`/admin/projetos/${P}/marcos`));
    expect(drawer()).not.toBeInTheDocument();
  });

  it('foto com falha na fila impede fechar; a gaveta mostra o erro', async () => {
    const user = userEvent.setup();
    renderItemsPanel(leaderUser);
    server.use(
      http.post('/api/projects/:id/photos/upload-url', () =>
        HttpResponse.json({ photoId: 'ph-1', uploadUrl: 'https://storage.test/ph-1', headers: {} }),
      ),
      http.post('/api/photos/:id/confirm', () => HttpResponse.json({ error: { code: 'x', message: 'Falha ao confirmar.' } }, { status: 500 })),
    );
    const input = (await screen.findByLabelText('Escolher fotos')) as HTMLInputElement;
    await user.upload(input, new File(['x'], 'a.png', { type: 'image/png' }));
    await screen.findByText('Falha ao confirmar.', { selector: '[role=alert]' });
    await user.click(within(drawer()!).getByRole('button', { name: 'Fechar' }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(drawer()).toBeInTheDocument();
    expect(within(drawer()!).getByRole('button', { name: 'Não salvo · Tentar de novo' })).toBeInTheDocument();
  });

  it('foto ainda enviando: fechar espera o envio terminar', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    vi.mocked(uploadToStorage).mockImplementation(() => new Promise<void>((r) => (release = r)));
    renderItemsPanel(leaderUser);
    const confirmed: string[] = [];
    server.use(
      http.post('/api/projects/:id/photos/upload-url', () =>
        HttpResponse.json({ photoId: 'ph-1', uploadUrl: 'https://storage.test/ph-1', headers: {} }),
      ),
      http.post('/api/photos/:id/confirm', ({ params }) => {
        confirmed.push(String(params.id));
        return HttpResponse.json({ photo: { id: params.id } });
      }),
    );
    const input = (await screen.findByLabelText('Escolher fotos')) as HTMLInputElement;
    await user.upload(input, new File(['x'], 'a.png', { type: 'image/png' }));
    await waitFor(() => expect(uploadToStorage).toHaveBeenCalled());
    await user.click(within(drawer()!).getByRole('button', { name: 'Fechar' }));
    expect(drawer()).toBeInTheDocument();
    release();
    await waitFor(() => expect(drawer()).not.toBeInTheDocument());
    expect(confirmed).toEqual(['ph-1']);
  });

  it('excluir o item com edição pendente fecha sem salvar e sem erro', async () => {
    const user = userEvent.setup();
    const { router } = renderItemsPanel(adminUser);
    await screen.findByRole('slider', { name: 'Progresso de Montagem em campo' });
    const patches: unknown[] = [];
    server.use(
      http.patch('/api/stages/:id', async ({ request }) => {
        patches.push(await request.json());
        return HttpResponse.json({ error: { code: 'not_found', message: 'Não encontrado.' } }, { status: 404 });
      }),
      http.delete('/api/items/:id', () => new HttpResponse(null, { status: 204 })),
    );
    fireEvent.change(slider(), { target: { value: '75' } });
    await user.click(within(drawer()!).getByRole('button', { name: 'Excluir item' }));
    await user.click(screen.getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(drawer()).not.toBeInTheDocument());
    expect(loc(router)).toBe(`/admin/projetos/${P}/itens`);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 900));
    });
    expect(patches).toEqual([]);
    expect(screen.queryByText(/Não salvo/)).not.toBeInTheDocument();
  });
});
