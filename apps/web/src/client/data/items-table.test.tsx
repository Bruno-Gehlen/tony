import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OverviewItem, OverviewResponse } from '@tony/shared';
import { ctItem, itemDetailFixture, overviewFixture } from '../../../test/fixtures';
import { renderClient } from '../../../test/client';
import { http, HttpResponse, server } from '../../../test/msw';
import { hasWebGL2 } from '../../lib/webgl';
import { ItemsTable } from './ItemsTable';
import { Pendings } from './Pendings';

vi.mock('../../lib/webgl', () => ({ hasWebGL2: vi.fn(() => false) }));
// As fixtures são da usina antiga (CT-01): o modelo 3D ganha peças com essas tags.
vi.mock('@tony/demo-model', async (importOriginal) =>
  (await import('../../../test/legacy-plant')).withLegacyPlant(await importOriginal()),
);
// Testes de DOM não carregam Three.js: o canvas é um dublê.
vi.mock('../hologram/HoloCanvas', () => ({ default: () => <div data-testid="holo-canvas" /> }));

type Zone = OverviewResponse['zones'][number];

const zones: Zone[] = [
  { id: 'zone-z1', code: 'Z1', name: 'Recepção', position: 1, percent: 90, plannedPercent: 90, itemCount: 1 },
  { id: 'zone-z2', code: 'Z2', name: 'Peneiramento', position: 2, percent: 40, plannedPercent: 70, itemCount: 1 },
  ...overviewFixture.zones,
];

const mk = (o: Partial<OverviewItem>): OverviewItem => ({ ...ctItem, ...o });
const items: OverviewItem[] = [
  ctItem,
  mk({ id: 'item-tr', tag: 'TR-01', name: 'Trommel', zoneId: 'zone-z2', percent: 40, plannedPercent: 70, situation: 'late', deviationDays: 12, forecastEnd: '2027-02-10' }),
  mk({ id: 'item-ea', tag: 'EA-01', name: 'Esteira de alimentação', zoneId: 'zone-z1', percent: 90, plannedPercent: 90, situation: 'on_track', deviationDays: 0, forecastEnd: '2027-01-10' }),
  mk({ id: 'item-pr', tag: 'PR-01', name: 'Prensa enfardadeira', position: 1, percent: 0, plannedPercent: null, situation: null, deviationDays: null, forecastEnd: null, updatedAt: null }),
];

function renderTable(extra: Partial<Parameters<typeof ItemsTable>[0]> = {}) {
  const onOpen = vi.fn();
  render(<ItemsTable items={items} zones={zones} highlightTag={null} hologramAvailable onOpen={onOpen} {...extra} />);
  return { onOpen };
}

const table = () => screen.getByRole('table', { name: 'Itens da usina' });
const bodyRows = () => within(table()).getAllByRole('row').slice(1);
const tags = () => bodyRows().map((r) => within(r).getAllByRole('cell')[0]!.textContent);

describe('Tabela de itens', () => {
  it('busca "cabine" e "CABINE" e "cabíne" acha CT-01', async () => {
    renderTable();
    const search = screen.getByRole('searchbox', { name: 'Buscar item ou tag' });
    for (const q of ['cabine', 'CABINE', 'cabíne']) {
      await userEvent.clear(search);
      await userEvent.type(search, q);
      expect(tags()).toEqual(['CT-01']);
    }
    await userEvent.clear(search);
    await userEvent.type(search, 'tr-01');
    expect(tags()).toEqual(['TR-01']);
    await userEvent.clear(search);
    await userEvent.type(search, 'xyz');
    expect(screen.getByText('Nenhum item com esses filtros.')).toBeInTheDocument();
  });

  it('filtro Atrasado mostra só itens late; ordenar por progresso inverte no segundo clique e marca aria-sort', async () => {
    renderTable();
    // Padrão: por zona (ordem da zona, depois do item).
    expect(tags()).toEqual(['EA-01', 'TR-01', 'CT-01', 'PR-01']);

    const situation = screen.getByRole('group', { name: 'Situação' });
    await userEvent.click(within(situation).getByRole('button', { name: 'Atrasado' }));
    expect(within(situation).getByRole('button', { name: 'Atrasado' })).toHaveAttribute('aria-pressed', 'true');
    expect(tags()).toEqual(['TR-01']);
    const late = bodyRows()[0]!;
    expect(late).toHaveTextContent('▲');
    expect(late).toHaveTextContent('Atrasado');
    expect(late).toHaveTextContent('+12 d');
    await userEvent.click(within(situation).getByRole('button', { name: 'Todas' }));

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Zona' }), 'zone-z3');
    expect(tags()).toEqual(['CT-01', 'PR-01']);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Zona' }), '');

    const header = screen.getByRole('columnheader', { name: /Progresso/ });
    expect(header).toHaveAttribute('aria-sort', 'none');
    await userEvent.click(within(header).getByRole('button'));
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    expect(tags()).toEqual(['PR-01', 'TR-01', 'CT-01', 'EA-01']);
    await userEvent.click(within(header).getByRole('button'));
    expect(header).toHaveAttribute('aria-sort', 'descending');
    expect(tags()).toEqual(['EA-01', 'CT-01', 'TR-01', 'PR-01']);
    expect(screen.getByRole('columnheader', { name: /Zona/ })).toHaveAttribute('aria-sort', 'none');
  });

  it('item sem planejamento mostra "—" em término e situação', () => {
    renderTable();
    const row = bodyRows().find((r) => r.textContent?.includes('PR-01'))!;
    const cells = within(row).getAllByRole('cell');
    const headers = within(table()).getAllByRole('columnheader').map((h) => h.textContent);
    expect(cells[headers.findIndex((h) => h?.startsWith('Término'))]).toHaveTextContent(/^—$/);
    expect(cells[headers.findIndex((h) => h?.startsWith('Situação'))]).toHaveTextContent(/^—$/);
    expect(cells[headers.findIndex((h) => h === 'Atualizado')]).toHaveTextContent(/^—$/);
    expect(row.textContent).not.toMatch(/NaN|undefined|null/);
  });

  it('etapa atual: uma bolinha por etapa (cheia, meia, vazia) e o nome', () => {
    renderTable();
    const row = bodyRows().find((r) => r.textContent?.includes('CT-01'))!;
    const dots = row.querySelectorAll('[data-dot]');
    expect([...dots].map((d) => d.getAttribute('data-dot'))).toEqual(['full', 'full', 'full', 'half', 'empty']);
    expect(row).toHaveTextContent('Montagem em campo');
  });

  it('no celular a tabela vira cartões, com os mesmos filtros', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 760px)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      const { onOpen } = renderTable({ highlightTag: 'TR-01' });
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      const list = screen.getByRole('list', { name: 'Itens da usina' });
      expect(within(list).getAllByRole('button')).toHaveLength(4);
      const tr = within(list).getByRole('button', { name: /TR-01/ });
      expect(tr).toHaveAttribute('aria-current', 'true');
      expect(tr).toHaveFocus();
      await userEvent.click(within(screen.getByRole('group', { name: 'Situação' })).getByRole('button', { name: 'No prazo' }));
      expect(within(list).getAllByRole('button').map((b) => b.getAttribute('data-tag'))).toEqual(['EA-01']);
      await userEvent.click(within(list).getByRole('button', { name: /EA-01/ }));
      expect(onOpen).toHaveBeenCalledWith(items[2]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('"◈ Ver" e a linha chamam onOpen', async () => {
    const { onOpen } = renderTable();
    await userEvent.click(screen.getByRole('button', { name: 'Ver CT-01 no holograma' }));
    expect(onOpen).toHaveBeenCalledWith(ctItem);
    await userEvent.click(within(bodyRows()[0]!).getAllByRole('cell')[1]!);
    expect(onOpen).toHaveBeenLastCalledWith(items[2]);
  });

  it('sem holograma, sem a coluna "◈ Ver"', () => {
    renderTable({ hologramAvailable: false });
    expect(screen.queryByRole('button', { name: /no holograma/ })).not.toBeInTheDocument();
    expect(within(table()).getAllByRole('columnheader')).toHaveLength(8);
  });

  it('item sem peça no modelo 3D: sem "◈ Ver" e com a nota "sem peça no modelo 3D"', () => {
    renderTable({ withoutNode: new Set(['TR-01']) });
    expect(screen.queryByRole('button', { name: 'Ver TR-01 no holograma' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver CT-01 no holograma' })).toBeInTheDocument();
    const tr = bodyRows().find((r) => r.getAttribute('data-tag') === 'TR-01')!;
    expect(tr).toHaveTextContent('sem peça no modelo 3D');
    const ct = bodyRows().find((r) => r.getAttribute('data-tag') === 'CT-01')!;
    expect(ct).not.toHaveTextContent('sem peça no modelo 3D');
  });

  it('no celular, o cartão de item sem peça mostra "sem peça no modelo 3D"', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 760px)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      renderTable({ withoutNode: new Set(['TR-01']) });
      const list = screen.getByRole('list', { name: 'Itens da usina' });
      expect(within(list).getByRole('button', { name: /TR-01/ })).toHaveTextContent('sem peça no modelo 3D');
      expect(within(list).getByRole('button', { name: /CT-01/ })).not.toHaveTextContent('sem peça no modelo 3D');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Tabela de itens no Acompanhamento', () => {
  beforeEach(() => vi.mocked(hasWebGL2).mockReturnValue(true));
  afterEach(() => vi.mocked(hasWebGL2).mockReturnValue(false));

  it('clique na linha muda para o holograma com ?item=CT-01', async () => {
    const { router } = renderClient('/p/0427?modo=dados');
    const row = await screen.findByRole('row', { name: /CT-01/ });
    await userEvent.click(within(row).getAllByRole('cell')[1]!);
    await waitFor(() => expect(router.state.location.search).toBe('?item=CT-01'));
    expect(screen.getByRole('button', { name: 'Holograma' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('?modo=dados&item=CT-01 destaca a linha e dá foco a ela', async () => {
    renderClient('/p/0427?modo=dados&item=CT-01');
    const row = await screen.findByRole('row', { name: /CT-01/ });
    expect(row).toHaveAttribute('aria-current', 'true');
    await waitFor(() => expect(row).toHaveFocus());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sem holograma, o clique abre o detalhe numa gaveta e "◈ Ver" não aparece', async () => {
    vi.mocked(hasWebGL2).mockReturnValue(false);
    server.use(http.get('/api/items/:id', () => HttpResponse.json(itemDetailFixture)));
    const { router } = renderClient('/p/0427');
    const row = await screen.findByRole('row', { name: /CT-01/ });
    expect(screen.queryByRole('button', { name: /no holograma/ })).not.toBeInTheDocument();
    await userEvent.click(within(row).getAllByRole('cell')[1]!);
    const drawer = await screen.findByRole('dialog', { name: 'Detalhe do item' });
    expect(await within(drawer).findByRole('heading', { name: 'Cabine de triagem' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: /holograma|Ver nos dados/ })).not.toBeInTheDocument();
    expect(router.state.location.search).toContain('item=CT-01');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Detalhe do item' })).not.toBeInTheDocument());
    expect(router.state.location.search).not.toContain('item=');
  });

  it('item sem peça no modelo 3D abre o detalhe numa gaveta, fica no Dados e mostra "Sem peça no modelo 3D"', async () => {
    const xx = { ...ctItem, id: 'item-xx-99', tag: 'XX-99', name: 'Peça fora do modelo' };
    server.use(
      http.get('/api/items/:id', () =>
        HttpResponse.json({ ...itemDetailFixture, item: { ...itemDetailFixture.item, id: xx.id, tag: xx.tag, name: xx.name } }),
      ),
    );
    const { router } = renderClient('/p/0427?modo=dados', { overview: { ...overviewFixture, items: [ctItem, xx] } });
    const row = await screen.findByRole('row', { name: /XX-99/ });
    expect(within(row).queryByRole('button', { name: /no holograma/ })).not.toBeInTheDocument();
    expect(row).toHaveTextContent('sem peça no modelo 3D');
    await userEvent.click(within(row).getAllByRole('cell')[1]!);
    const drawer = await screen.findByRole('dialog', { name: 'Detalhe do item' });
    expect(await within(drawer).findByText('Sem peça no modelo 3D')).toBeInTheDocument();
    expect(router.state.location.search).toContain('item=XX-99');
    expect(router.state.location.search).toContain('modo=dados');
    expect(screen.getByRole('button', { name: 'Dados' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Pendências', () => {
  it('pendência vencida mostra ▲ "Vencida" e vem antes das concluídas', () => {
    const base = overviewFixture.pendings[0]!;
    render(
      <Pendings
        pendings={[
          { ...base, id: 'p-done', title: 'Acesso viário para carretas', dueDate: '2026-11-28', status: 'done', dueSoon: false, overdue: false },
          { ...base, id: 'p-open', title: 'Licença de operação', owner: 'Órgão ambiental', dueDate: '2027-02-15', dueSoon: false, overdue: false },
          { ...base, id: 'p-soon', title: 'Ligação de energia', dueDate: '2026-12-20', dueSoon: true, overdue: false },
          { ...base, id: 'p-late', title: 'Projeto de drenagem aprovado', dueDate: '2026-12-01', dueSoon: false, overdue: true },
        ]}
      />,
    );
    const rows = screen.getAllByRole('listitem');
    expect(rows.map((r) => within(r).getByRole('heading').textContent)).toEqual([
      'Projeto de drenagem aprovado',
      'Ligação de energia',
      'Licença de operação',
      'Acesso viário para carretas',
    ]);
    expect(rows[0]).toHaveTextContent('▲');
    expect(rows[0]).toHaveTextContent('Vencida');
    expect(rows[0]).toHaveTextContent('01/12/2026');
    expect(rows[1]).toHaveTextContent('!');
    expect(rows[1]).toHaveTextContent('Vence em breve');
    expect(rows[2]).toHaveTextContent('Aberta');
    expect(rows[2]).toHaveTextContent('Responsável: Órgão ambiental');
    expect(rows[3]).toHaveTextContent('✓');
    expect(rows[3]).toHaveTextContent('Concluída');
  });

  it('sem pendências mostra o texto do estado vazio', () => {
    render(<Pendings pendings={[]} />);
    expect(screen.getByText('Nenhuma pendência do cliente.')).toBeInTheDocument();
  });
});
