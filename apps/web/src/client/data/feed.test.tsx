import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FeedItem } from '@tony/shared';
import { overviewFixture } from '../../../test/fixtures';
import { renderClient } from '../../../test/client';
import { http, HttpResponse, server } from '../../../test/msw';
import { FeedList } from './FeedList';

const entry = (o: Partial<FeedItem>): FeedItem => ({
  id: 'f-1',
  itemId: 'item-ct-01',
  itemName: 'Cabine de triagem',
  itemTag: 'CT-01',
  user: { name: 'Líder Demo' },
  startedAt: '2026-12-13T14:00:00.000Z',
  endedAt: '2026-12-13T14:20:00.000Z',
  summary: 'Montagem em campo: 50% → 60%',
  clientNote: null,
  photos: [],
  ...o,
});

describe('Atualizações recentes', () => {
  it('mostra hora, "tag · item", resumo, nota em itálico e miniaturas', () => {
    render(
      <FeedList
        entries={[
          entry({
            clientNote: 'Piso da plataforma instalado.',
            photos: [
              { id: 'ph-1', thumbUrl: 'https://s3/thumb-1.webp' },
              { id: 'ph-2', thumbUrl: 'https://s3/thumb-2.webp' },
            ],
          }),
        ]}
      />,
    );
    const li = screen.getByRole('listitem');
    expect(li).toHaveTextContent('CT-01 · Cabine de triagem');
    expect(li).toHaveTextContent('Montagem em campo: 50% → 60%');
    expect(within(li).getByText('Piso da plataforma instalado.').tagName).toBe('EM');
    expect(within(li).getAllByRole('img').map((i) => i.getAttribute('src'))).toEqual([
      'https://s3/thumb-1.webp',
      'https://s3/thumb-2.webp',
    ]);
    expect(li.querySelector('time')).toHaveAttribute('dateTime', '2026-12-13T14:20:00.000Z');
  });

  it('sem entradas mostra o estado vazio', () => {
    render(<FeedList entries={[]} />);
    expect(screen.getByText('Nenhuma atualização registrada ainda.')).toBeInTheDocument();
  });

  it('Ver todas carrega a primeira página e "Carregar mais" usa nextBefore', async () => {
    const page1 = Array.from({ length: 20 }, (_, i) => entry({ id: `p1-${i}`, summary: `Resumo ${i + 1}` }));
    const page2 = [entry({ id: 'p2-0', summary: 'Resumo antigo' })];
    const requests: string[] = [];
    renderClient('/p/0427?modo=dados', { overview: { ...overviewFixture, feed: [entry({ summary: 'Resumo recente' })] } });
    server.use(
      http.get('/api/projects/:id/feed', ({ request }) => {
        const url = new URL(request.url);
        requests.push(url.search);
        return url.searchParams.get('before') === '2026-12-01T10:00:00.000Z'
          ? HttpResponse.json({ feed: page2, nextBefore: null })
          : HttpResponse.json({ feed: page1, nextBefore: '2026-12-01T10:00:00.000Z' });
      }),
    );
    expect(await screen.findByText('Resumo recente')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver todas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Todas as atualizações' });
    expect(await within(dialog).findByText('Resumo 20')).toBeInTheDocument();
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(20);
    expect(requests).toEqual(['?limit=20']);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Carregar mais' }));
    expect(await within(dialog).findByText('Resumo antigo')).toBeInTheDocument();
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(21);
    expect(requests).toEqual(['?limit=20', '?limit=20&before=2026-12-01T10%3A00%3A00.000Z']);
    expect(within(dialog).queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog', { name: 'Todas as atualizações' })).not.toBeInTheDocument();
  });
});
