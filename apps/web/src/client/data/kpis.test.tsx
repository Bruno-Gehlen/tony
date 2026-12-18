import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { OverviewResponse } from '@tony/shared';
import { overviewFixture } from '../../../test/fixtures';
import { Kpis } from './Kpis';

const card = (label: string) => screen.getByRole('group', { name: label });

describe('Kpis', () => {
  it('mostra 74%, "−4 p.p. vs. planejado", 19/03/2027, "+4 d vs. contrato", "faltam 96 dias"', () => {
    const kpis: OverviewResponse['kpis'] = {
      ...overviewFixture.kpis,
      civil: { percent: 40, remaining: ['Fechamento lateral', 'Piso', 'Calhas', 'Pintura'] },
      equipment: { assembled: 3, total: 12, assembling: 2, inTransit: 4 },
      pendings: { open: 2, dueIn7Days: 1 },
    };
    render(<Kpis kpis={kpis} />);
    const progress = card('Progresso geral');
    expect(progress).toHaveTextContent('74%');
    expect(progress).toHaveTextContent('−4 p.p. vs. planejado');
    expect(within(progress).getByRole('img', { name: 'Últimas semanas: de 60% a 74%' })).toBeInTheDocument();

    const delivery = card('Entrega prevista');
    expect(delivery).toHaveTextContent('19/03/2027');
    expect(delivery).toHaveTextContent('+4 d vs. contrato');
    expect(delivery).toHaveTextContent('faltam 96 dias');

    const equipment = card('Equipamentos montados');
    expect(equipment).toHaveTextContent('3 de 12');
    expect(equipment).toHaveTextContent('2 em montagem · 4 fabricados');

    const civil = card('Obra civil · galpão');
    expect(civil).toHaveTextContent('40%');
    expect(within(civil).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Fechamento lateral',
      'Piso',
      'Calhas',
    ]);

    const pendings = card('Pendências do cliente');
    expect(pendings).toHaveTextContent('2');
    expect(pendings).toHaveTextContent('1 vence em 7 dias');
  });

  it('com kpis nulos mostra "—" e não desenha o minigráfico', () => {
    const { container } = render(
      <Kpis
        kpis={{
          progress: { percent: null, plannedPercent: null, deltaPp: null, spark: [74] },
          delivery: { forecast: null, contract: '2027-03-15', deviationDays: null, daysLeft: null },
          equipment: { assembled: 0, total: 0, assembling: 0, inTransit: 0 },
          civil: { percent: null, remaining: [] },
          pendings: { open: 0, dueIn7Days: 0 },
        }}
      />,
    );
    expect(card('Progresso geral')).toHaveTextContent('—');
    expect(card('Progresso geral')).not.toHaveTextContent('p.p.');
    expect(card('Entrega prevista')).not.toHaveTextContent(/\d{2}\/\d{2}\/\d{4}/);
    expect(card('Entrega prevista')).toHaveTextContent('—');
    expect(screen.queryByRole('group', { name: 'Obra civil · galpão' })).toBeNull();
    expect(container.querySelector('svg')).toBeNull();
    expect(container.innerHTML).not.toContain('NaN');
  });

  it('sem obra civil (percent nulo) o cartão não é renderizado; com número, aparece', () => {
    const { rerender } = render(<Kpis kpis={{ ...overviewFixture.kpis, civil: { percent: null, remaining: [] } }} />);
    expect(screen.queryByRole('group', { name: 'Obra civil · galpão' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Indicadores' }).className).toMatch(/kpisFour/);
    rerender(<Kpis kpis={{ ...overviewFixture.kpis, civil: { percent: 0, remaining: [] } }} />);
    expect(card('Obra civil · galpão')).toHaveTextContent('0%');
    expect(screen.getByRole('region', { name: 'Indicadores' }).className).not.toMatch(/kpisFour/);
  });
});
