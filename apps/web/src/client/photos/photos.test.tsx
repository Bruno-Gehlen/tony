import { describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OverviewResponse, PhotoDto } from '@tony/shared';
import { ctItem, overviewFixture } from '../../../test/fixtures';
import { renderClient } from '../../../test/client';
import { http, HttpResponse, server } from '../../../test/msw';

const photo = (n: number, o: Partial<PhotoDto> = {}): PhotoDto => ({
  id: `ph-${n}`,
  itemId: ctItem.id,
  itemName: ctItem.name,
  zoneId: 'zone-z3',
  caption: `Legenda ${n}`,
  origin: 'site',
  takenAt: '2026-12-12T15:00:00.000Z',
  thumbUrl: `https://s3/thumb-${n}.webp`,
  mediumUrl: `https://s3/medium-${n}.webp`,
  originalUrl: `https://s3/original-${n}.webp`,
  ...o,
});

const twoZones: OverviewResponse = {
  ...overviewFixture,
  zones: [...overviewFixture.zones, { id: 'zone-z1', code: 'Z1', name: 'Recepção', position: 1, percent: 0, plannedPercent: 0, itemCount: 1 }],
  items: [ctItem, { ...ctItem, id: 'item-mo-01', zoneId: 'zone-z1', tag: 'MO-01', name: 'Moega' }],
};

function listPhotos(pages: Record<string, { photos: PhotoDto[]; nextBefore: string | null }> | PhotoDto[]) {
  const searches: string[] = [];
  server.use(
    http.get('/api/projects/:id/photos', ({ request }) => {
      const url = new URL(request.url);
      searches.push(url.search);
      if (Array.isArray(pages)) return HttpResponse.json({ photos: pages, nextBefore: null });
      return HttpResponse.json(pages[url.searchParams.get('before') ?? ''] ?? { photos: [], nextBefore: null });
    }),
  );
  return searches;
}

describe('galeria de fotos', () => {
  it('filtro de período envia from/to com -03:00 e origem obra envia site', async () => {
    renderClient('/p/0427/fotos', { overview: twoZones });
    const searches = listPhotos([photo(1)]);
    await screen.findByAltText('Legenda 1');
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-12-10' } });
    await userEvent.selectOptions(screen.getByLabelText('Origem'), 'Obra');
    await waitFor(() => {
      const last = new URLSearchParams(searches[searches.length - 1]);
      expect(last.get('from')).toBe('2026-12-01T00:00:00-03:00');
      expect(last.get('to')).toBe('2026-12-10T23:59:59.999-03:00');
      expect(last.get('origin')).toBe('site');
      expect(last.get('limit')).toBe('40');
    });
  });

  it('escolher a zona limita a lista de itens', async () => {
    renderClient('/p/0427/fotos', { overview: twoZones });
    listPhotos([photo(1)]);
    await screen.findByAltText('Legenda 1');
    const item = screen.getByLabelText('Item');
    expect(within(item).getAllByRole('option').map((o) => o.textContent)).toEqual(['Todos', 'CT-01 · Cabine de triagem', 'MO-01 · Moega']);
    await userEvent.selectOptions(screen.getByLabelText('Zona'), 'Z1 · Recepção');
    expect(within(item).getAllByRole('option').map((o) => o.textContent)).toEqual(['Todos', 'MO-01 · Moega']);
  });

  it('Carregar mais pede a próxima página com before', async () => {
    renderClient('/p/0427/fotos');
    const searches = listPhotos({
      '': { photos: [photo(1)], nextBefore: '2026-12-12T15:00:00.000Z' },
      '2026-12-12T15:00:00.000Z': { photos: [photo(2)], nextBefore: null },
    });
    await screen.findByAltText('Legenda 1');
    await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }));
    await screen.findByAltText('Legenda 2');
    expect(new URLSearchParams(searches[1]).get('before')).toBe('2026-12-12T15:00:00.000Z');
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('miniatura mostra data, origem e tag · item; sem data mostra "sem data"', async () => {
    renderClient('/p/0427/fotos');
    listPhotos([photo(1), photo(2, { takenAt: null, origin: 'factory', caption: null })]);
    await screen.findByAltText('Legenda 1');
    const grid = screen.getByRole('list', { name: 'Fotos' });
    expect(within(grid).getByText('12/12/2026')).toBeInTheDocument();
    // A legenda vem ao lado da data; sem legenda, nada aparece no lugar.
    expect(within(grid).getByText('Legenda 1').previousElementSibling).toHaveTextContent('12/12/2026');
    expect(within(grid).queryByText('Legenda 2')).not.toBeInTheDocument();
    expect(within(grid).getByText('sem data')).toBeInTheDocument();
    expect(within(grid).getByText('Fábrica')).toBeInTheDocument();
    expect(within(grid).getByText('Obra')).toBeInTheDocument();
    expect(within(grid).getAllByText('CT-01 · Cabine de triagem')).toHaveLength(2);
  });

  it('visualizador: → vai à próxima, Esc fecha e devolve o foco à miniatura', async () => {
    renderClient('/p/0427/fotos');
    listPhotos([photo(1), photo(2)]);
    await screen.findByAltText('Legenda 1');
    const thumb = screen.getByRole('button', { name: /Abrir foto: Legenda 1/ });
    await userEvent.click(thumb);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByAltText('Legenda 1')).toHaveAttribute('src', 'https://s3/medium-1.webp');
    expect(within(dialog).getByRole('link', { name: 'Abrir original' })).toHaveAttribute('href', 'https://s3/original-1.webp');
    await userEvent.keyboard('{ArrowRight}');
    expect(within(dialog).getByAltText('Legenda 2')).toHaveAttribute('src', 'https://s3/medium-2.webp');
    await userEvent.keyboard('{ArrowLeft}');
    expect(within(dialog).getByAltText('Legenda 1')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(thumb).toHaveFocus();
  });

  it('visualizador prende o foco com Tab', async () => {
    renderClient('/p/0427/fotos');
    listPhotos([photo(1), photo(2)]);
    await screen.findByAltText('Legenda 1');
    await userEvent.click(screen.getByRole('button', { name: /Abrir foto: Legenda 1/ }));
    const dialog = await screen.findByRole('dialog');
    for (let i = 0; i < 8; i++) {
      await userEvent.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await userEvent.tab({ shift: true });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('imagem que falha recarrega a lista uma vez', async () => {
    renderClient('/p/0427/fotos');
    const searches = listPhotos([photo(1)]);
    const img = await screen.findByAltText('Legenda 1');
    fireEvent.error(img);
    await waitFor(() => expect(searches).toHaveLength(2));
    fireEvent.error(img);
    await new Promise((r) => setTimeout(r, 50));
    expect(searches).toHaveLength(2);
  });

  it('sem fotos mostra o estado vazio; com filtros oferece Limpar filtros', async () => {
    const { router } = renderClient('/p/0427/fotos');
    listPhotos([]);
    expect(await screen.findByText('Nenhuma foto encontrada.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Origem'), 'Fábrica');
    expect(router.state.location.search).toBe('?origem=fabrica');
    await userEvent.click(screen.getAllByRole('button', { name: 'Limpar filtros' })[0]!);
    expect(router.state.location.search).toBe('');
  });
});
