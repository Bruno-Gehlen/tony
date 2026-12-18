import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { overviewFixture } from '../../../test/fixtures';
import { ZoneGauges } from './ZoneGauges';

const zone = overviewFixture.zones[0]!;

describe('ZoneGauges', () => {
  it('zona Catação mostra 74%, traço em 78% e "1 item · 4 p.p. atrás"', () => {
    const { container } = render(<ZoneGauges zones={overviewFixture.zones} />);
    expect(screen.getByText('Z3 · Catação')).toBeInTheDocument();
    expect(screen.getByText('74%')).toBeInTheDocument();
    expect(screen.getByText('1 item · 4 p.p. atrás')).toBeInTheDocument();
    const fill = container.querySelector('[data-part="fill"]') as HTMLElement;
    const mark = container.querySelector('[data-part="planned"]') as HTMLElement;
    expect(fill.style.width).toBe('74%');
    expect(mark.style.left).toBe('78%');
  });

  it('realizado em dia ou à frente mostra "em dia" e plural de itens', () => {
    render(<ZoneGauges zones={[{ ...zone, percent: 80, plannedPercent: 78, itemCount: 3 }]} />);
    expect(screen.getByText('3 itens · em dia')).toBeInTheDocument();
  });

  it('zona com itens sem planejamento mostra "sem planejamento", nunca "em dia"', () => {
    render(<ZoneGauges zones={[{ ...zone, percent: 40, plannedPercent: null, itemCount: 2 }]} />);
    expect(screen.getByText('2 itens · sem planejamento')).toBeInTheDocument();
    expect(screen.queryByText(/em dia/)).toBeNull();
  });

  it('zona com itens e realizado nulo mostra "sem planejamento"', () => {
    render(<ZoneGauges zones={[{ ...zone, percent: null, plannedPercent: 50, itemCount: 1 }]} />);
    expect(screen.getByText('1 item · sem planejamento')).toBeInTheDocument();
  });

  it('p.p. atrás bate com os percentuais arredondados mostrados (74% contra 79% → 5 p.p.)', () => {
    render(<ZoneGauges zones={[{ ...zone, percent: 74.4, plannedPercent: 78.6, itemCount: 1 }]} />);
    expect(screen.getByText('74%')).toBeInTheDocument();
    expect(screen.getByText('1 item · 5 p.p. atrás')).toBeInTheDocument();
  });

  it('zona sem itens mostra "—" e "0 itens · em dia" sem NaN', () => {
    const { container } = render(
      <ZoneGauges zones={[{ ...zone, percent: null, plannedPercent: null, itemCount: 0 }]} />,
    );
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('0 itens · em dia')).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('NaN');
    expect(container.querySelector('[data-part="planned"]')).toBeNull();
  });
});
