import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { CurvePoint } from '@tony/shared';
import { SCurve } from './SCurve';

const points: CurvePoint[] = [
  { date: '2026-10-05', planned: 40, actual: 38 },
  { date: '2026-10-26', planned: 55, actual: 50 },
  { date: '2026-11-30', planned: 70, actual: 66 },
  { date: '2026-12-13', planned: 78, actual: 74 },
  { date: '2027-01-10', planned: 90, actual: null },
  { date: '2027-03-15', planned: 100, actual: null },
];

const view = () => <SCurve points={points} today="2026-12-13" contractDelivery="2027-03-15" />;

describe('SCurve', () => {
  it('desenha as duas séries e as linhas Hoje e Contrato', () => {
    const { container } = render(view());
    expect(container.querySelector('path[data-series="actual"]')).toBeInTheDocument();
    expect(container.querySelector('path[data-series="planned"]')).toBeInTheDocument();
    const svg = screen.getByRole('img');
    expect(within(svg as unknown as HTMLElement).getByText('Hoje')).toBeInTheDocument();
    expect(screen.getByText('Contrato')).toBeInTheDocument();
    expect(screen.getByText('74% realizado')).toBeInTheDocument();
    expect(screen.getByText('78% planejado')).toBeInTheDocument();
  });

  it('sem data de contrato não desenha a linha Contrato', () => {
    render(<SCurve points={points} today="2026-12-13" contractDelivery={null} />);
    expect(screen.queryByText('Contrato')).toBeNull();
  });

  it('ponto com actual nulo encerra a linha realizada sem NaN', () => {
    const { container } = render(view());
    const d = container.querySelector('path[data-series="actual"]')!.getAttribute('d')!;
    expect(d.match(/[ML]/g)).toHaveLength(4);
    expect(container.innerHTML).not.toContain('NaN');
  });

  it('Ver tabela mostra uma linha por mês com planejado, realizado e diferença', () => {
    render(view());
    fireEvent.click(screen.getByRole('button', { name: 'Ver tabela' }));
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      'out/2655%50%−5 p.p.',
      'nov/2670%66%−4 p.p.',
      'dez/2678%74%−4 p.p.',
      'jan/2790%——',
      'mar/27100%——',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Ver gráfico' }));
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('setas do teclado movem o cursor e o quadro mostra a semana', () => {
    render(view());
    const chart = screen.getByRole('img');
    chart.focus();
    fireEvent.keyDown(chart, { key: 'ArrowRight' });
    expect(screen.getByRole('status')).toHaveTextContent('13/12/2026');
    fireEvent.keyDown(chart, { key: 'ArrowRight' });
    const tip = screen.getByRole('status');
    expect(tip).toHaveTextContent('10/01/2027');
    expect(tip).toHaveTextContent('Planejado: 90%');
    expect(tip).toHaveTextContent('Realizado: —');
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    expect(screen.getByRole('status')).toHaveTextContent('13/12/2026');
    expect(screen.getByRole('status')).toHaveTextContent('Realizado: 74%');
    expect(screen.getByRole('status')).toHaveTextContent('Diferença: −4 p.p.');
  });

  it('sem pontos mostra o texto de estado vazio', () => {
    const { container } = render(<SCurve points={[]} today="2026-12-13" contractDelivery={null} />);
    expect(screen.getByText('A curva aparece quando o planejamento do projeto for preenchido.')).toBeInTheDocument();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('lista que encolhe com o cursor ativo não derruba a página', () => {
    const { rerender } = render(view());
    const chart = screen.getByRole('img');
    for (let i = 0; i < 6; i++) fireEvent.keyDown(chart, { key: 'ArrowRight' });
    expect(screen.getByRole('status')).toHaveTextContent('15/03/2027');
    expect(() =>
      rerender(<SCurve points={points.slice(0, 2)} today="2026-12-13" contractDelivery="2027-03-15" />),
    ).not.toThrow();
    expect(screen.getByRole('status')).toHaveTextContent('26/10/2026');
  });
});
