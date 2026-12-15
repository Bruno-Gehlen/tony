import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import type { OverviewItem, OverviewResponse, ProjectDetailResponse } from '@tony/shared';
import { renderWithProviders } from '../../../test/render';
import { http, HttpResponse, server } from '../../../test/msw';
import { ctItem, itemDetailFixture, leaderUser, overviewFixture } from '../../../test/fixtures';
import { AppRoutes } from '../../router';

const P = overviewFixture.project.id;

const blItem: OverviewItem = {
  ...ctItem,
  id: 'item-bl-01',
  zoneId: 'zone-z1',
  tag: 'BL-01',
  name: 'Balança rodoviária',
  percent: null,
  plannedPercent: null,
  currentStage: null,
  currentStageName: null,
  forecastEnd: null,
  deviationDays: null,
  situation: null,
  updatedAt: null,
  stages: [],
};
const esItem: OverviewItem = {
  ...ctItem,
  id: 'item-es-02',
  tag: 'ES-02',
  name: 'Esteira de catação',
  percent: 30,
  situation: 'late',
  deviationDays: 12,
};

const overview: OverviewResponse = {
  ...overviewFixture,
  zones: [
    ...overviewFixture.zones,
    { id: 'zone-z1', code: 'Z1', name: 'Recepção', position: 1, percent: null, plannedPercent: null, itemCount: 1 },
  ],
  items: [ctItem, esItem, blItem],
};

const detail: ProjectDetailResponse = {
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

function LocationProbe() {
  const loc = useLocation();
  return <output data-testid="loc">{loc.pathname + loc.search}</output>;
}

function setup() {
  server.use(
    http.get('/api/auth/me', () => HttpResponse.json({ user: leaderUser })),
    http.get('/api/projects/:id', () => HttpResponse.json(detail)),
    http.get('/api/projects/:id/overview', () => HttpResponse.json(overview)),
    http.get('/api/items/:id', () => HttpResponse.json(itemDetailFixture)),
  );
  return renderWithProviders(
    <>
      <AppRoutes />
      <LocationProbe />
    </>,
    { route: `/admin/projetos/${P}/itens`, user: leaderUser },
  );
}

describe('Itens e progresso', () => {
  it('agrupa por zona com o % da zona e mostra "—" para % nulo', async () => {
    setup();
    const z1 = await screen.findByRole('rowgroup', { name: 'Z1 · Recepção' });
    const z3 = screen.getByRole('rowgroup', { name: 'Z3 · Catação' });
    // Zonas na ordem da posição.
    expect(z1.compareDocumentPosition(z3) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(within(z3).getByRole('row', { name: /Z3 · Catação/ })).toHaveTextContent('74%');
    expect(within(z1).getByRole('row', { name: /Z1 · Recepção/ })).toHaveTextContent('—');

    const bl = within(z1).getByRole('row', { name: /BL-01/ });
    expect(bl).toHaveTextContent('Balança rodoviária');
    expect(within(bl).getAllByText('—').length).toBeGreaterThan(0);

    const ct = within(z3).getByRole('row', { name: /CT-01/ });
    expect(ct).toHaveTextContent('Montagem em campo');
    expect(ct).toHaveTextContent('74%');
    expect(ct).toHaveTextContent('25/01/2027');
    expect(ct).toHaveTextContent('Atenção');
  });

  it('filtro Atrasado mostra só itens late', async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByRole('row', { name: /CT-01/ });
    await user.click(screen.getByRole('button', { name: 'Atrasado' }));
    expect(screen.getByRole('row', { name: /ES-02/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /CT-01/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /BL-01/ })).not.toBeInTheDocument();
    // Zona sem item no filtro some.
    expect(screen.queryByRole('rowgroup', { name: 'Z1 · Recepção' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Todas' }));
    expect(screen.getByRole('row', { name: /BL-01/ })).toBeInTheDocument();
  });

  it('busca por tag ou nome', async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByRole('row', { name: /CT-01/ });
    await user.type(screen.getByRole('searchbox', { name: 'Buscar por tag ou nome' }), 'balanca');
    expect(screen.getByRole('row', { name: /BL-01/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /CT-01/ })).not.toBeInTheDocument();
  });

  it('Enter na linha abre a gaveta e põe ?item= na URL', async () => {
    const user = userEvent.setup();
    setup();
    const row = await screen.findByRole('row', { name: /CT-01/ });
    row.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('loc')).toHaveTextContent(`/admin/projetos/${P}/itens?item=${ctItem.id}`);
    expect(await screen.findByRole('dialog', { name: 'Cabine de triagem' })).toBeInTheDocument();
  });
});
