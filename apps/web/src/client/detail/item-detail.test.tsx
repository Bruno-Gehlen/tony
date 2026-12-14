import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import type { ItemDetailResponse, PhotoDto } from '@tony/shared';
import { ctItem, ctStages, itemDetailFixture, overviewFixture } from '../../../test/fixtures';
import { renderWithProviders } from '../../../test/render';
import { http, HttpResponse, server } from '../../../test/msw';
import { ItemDetailPanel } from './ItemDetailPanel';

const P = overviewFixture.project.id;

const photo = (o: Partial<PhotoDto>): PhotoDto => ({
  id: 'ph-1',
  itemId: ctItem.id,
  itemName: ctItem.name,
  zoneId: 'zone-z3',
  caption: null,
  origin: 'site',
  takenAt: '2026-12-12T15:00:00.000Z',
  thumbUrl: 'https://s3/thumb-1.webp',
  mediumUrl: 'https://s3/medium-1.webp',
  originalUrl: 'https://s3/original-1.webp',
  ...o,
});

function setup(detail: ItemDetailResponse | 'missing', photos: PhotoDto[] = []) {
  const photoRequests: string[] = [];
  server.use(
    http.get('/api/items/:id', () =>
      detail === 'missing'
        ? HttpResponse.json({ error: { code: 'not_found', message: 'Item não encontrado.' } }, { status: 404 })
        : HttpResponse.json(detail),
    ),
    http.get('/api/projects/:id/overview', () => HttpResponse.json(overviewFixture)),
    http.get('/api/projects/:id/photos', ({ request }) => {
      photoRequests.push(new URL(request.url).search);
      return HttpResponse.json({ photos, nextBefore: null });
    }),
  );
  return { photoRequests };
}

describe('ItemDetailPanel', () => {
  it('detalhe mostra etapas com "concluída" / "previsão 25/01" / "prevista 20/01"', async () => {
    const stages = ctStages.map((s) => (s.position === 3 ? { ...s, forecastEnd: '2027-01-25' } : s));
    const { photoRequests } = setup(
      {
        ...itemDetailFixture,
        item: { ...ctItem, stages },
        notes: [
          { id: 'n-1', text: 'Nota antiga', visibility: 'client', author: { name: 'Líder Demo' }, createdAt: '2026-12-10T10:00:00.000Z' },
          { id: 'n-2', text: 'Piso concluído, seguimos com as janelas.', visibility: 'client', author: { name: 'Líder Demo' }, createdAt: '2026-12-12T10:00:00.000Z' },
        ],
      },
      [photo({}), photo({ id: 'ph-2', origin: 'factory', takenAt: '2026-12-02T15:00:00.000Z' })],
    );
    const onShowInData = vi.fn();
    renderWithProviders(<ItemDetailPanel projectId={P} itemId={ctItem.id} onClose={() => {}} onShowInData={onShowInData} />);

    expect(await screen.findByRole('heading', { name: 'Cabine de triagem' })).toBeInTheDocument();
    expect(await screen.findByText('Z3 · CT-01')).toBeInTheDocument();
    expect(screen.getByText('Em montagem')).toBeInTheDocument();
    expect(screen.getByText('74%')).toBeInTheDocument();

    const etapas = within(screen.getByRole('list', { name: 'Etapas' })).getAllByRole('listitem');
    expect(etapas.map((li) => li.textContent)).toEqual([
      'Projetoconcluída100%',
      'Fabricaçãoconcluída100%',
      'Transporteconcluída100%',
      'Montagem em campoprevisão 25/0160%',
      'Testesprevista 20/010%',
    ]);

    const feito = within(screen.getByRole('list', { name: 'O que já foi feito' })).getAllByRole('listitem');
    expect(feito.map((li) => li.textContent)).toEqual([
      'Pilares e estrutura metálica montados',
      'Piso da plataforma e guarda-corpos',
      'Esteira de catação posicionada',
    ]);
    expect(within(screen.getByRole('list', { name: 'O que falta' })).getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByText('Piso concluído, seguimos com as janelas.')).toBeInTheDocument();
    expect(screen.queryByText('Nota antiga')).not.toBeInTheDocument();

    const fotos = screen.getByRole('list', { name: 'Fotos recentes' });
    expect(await within(fotos).findByText('Obra · 12/12')).toBeInTheDocument();
    expect(within(fotos).getByText('Fábrica · 02/12')).toBeInTheDocument();
    await userEvent.click(within(fotos).getAllByRole('button')[0]!);
    const viewer = await screen.findByRole('dialog');
    expect(viewer.parentElement?.parentElement).toBe(document.body);
    expect(within(viewer).getByRole('img')).toHaveAttribute('src', 'https://s3/medium-1.webp');
    await userEvent.keyboard('{Escape}');
    expect(photoRequests).toEqual([`?itemId=${ctItem.id}&limit=3`]);

    expect(screen.getByText(/^Atualizado /)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /holograma/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver nos dados →' }));
    expect(onShowInData).toHaveBeenCalled();
  });

  it('nota interna nunca aparece, mesmo mais recente e devolvida pela API (prévia de admin ou líder)', async () => {
    setup({
      ...itemDetailFixture,
      notes: [
        { id: 'n-c', text: 'Nota para o cliente', visibility: 'client', author: { name: 'Líder Demo' }, createdAt: '2026-12-10T10:00:00.000Z' },
        { id: 'n-i', text: 'nota interna: custo extra do guindaste', visibility: 'internal', author: { name: 'Líder Demo' }, createdAt: '2026-12-12T10:00:00.000Z' },
      ],
    });
    renderWithProviders(<ItemDetailPanel projectId={P} itemId={ctItem.id} onClose={() => {}} />);
    expect(await screen.findByRole('heading', { name: 'Cabine de triagem' })).toBeInTheDocument();
    expect(screen.getByText('Nota para o cliente')).toBeInTheDocument();
    expect(screen.queryByText(/nota interna/)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('guindaste');
  });

  it('só notas internas: a seção "Nota da equipe" não aparece', async () => {
    setup({
      ...itemDetailFixture,
      notes: [
        { id: 'n-i', text: 'nota interna: revisar solda', visibility: 'internal', author: { name: 'Líder Demo' }, createdAt: '2026-12-12T10:00:00.000Z' },
      ],
    });
    renderWithProviders(<ItemDetailPanel projectId={P} itemId={ctItem.id} onClose={() => {}} />);
    expect(await screen.findByRole('heading', { name: 'Cabine de triagem' })).toBeInTheDocument();
    expect(screen.queryByText('Nota da equipe')).not.toBeInTheDocument();
    expect(screen.queryByText(/nota interna/)).not.toBeInTheDocument();
  });

  it('item sem fotos e sem tarefas mostra os estados vazios', async () => {
    setup({ ...itemDetailFixture, tasks: { todo: [], done: [] } });
    const onShowInHologram = vi.fn();
    renderWithProviders(<ItemDetailPanel projectId={P} itemId={ctItem.id} onClose={() => {}} onShowInHologram={onShowInHologram} />);
    expect(await screen.findByText('Nenhuma foto deste item ainda.')).toBeInTheDocument();
    expect(screen.getByText('Nada registrado ainda.')).toBeInTheDocument();
    expect(screen.getByText('Nada pendente.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '◈ Ver no holograma' }));
    expect(onShowInHologram).toHaveBeenCalled();
  });

  it('detalhe de item excluído (404) chama onClose', async () => {
    setup('missing');
    const onClose = vi.fn();
    renderWithProviders(<ItemDetailPanel projectId={P} itemId={ctItem.id} onClose={onClose} />);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('com novas tentativas ligadas, o 404 fecha o painel logo (sem esperar as tentativas)', async () => {
    setup('missing');
    const onClose = vi.fn();
    // Como no app: o QueryClient tenta de novo por padrão.
    const qc = new QueryClient({ defaultOptions: { queries: { retry: 3 } } });
    render(
      <QueryClientProvider client={qc}>
        <ItemDetailPanel projectId={P} itemId={ctItem.id} onClose={onClose} />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1), { timeout: 500 });
    qc.clear();
  });
});
