import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { OverviewResponse } from '@tony/shared';
import { overviewFixture } from '../../../test/fixtures';
import { FieldSchedule } from './FieldSchedule';
import { StageFunnel } from './StageFunnel';
import { ZoneGauges } from './ZoneGauges';

const zone = overviewFixture.zones[0]!;
const row = overviewFixture.fieldSchedule[0]!;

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

describe('StageFunnel', () => {
  it('clicar na barra Montagem lista os itens dela; clicar de novo esconde', () => {
    render(<StageFunnel stages={overviewFixture.stageFunnel} items={overviewFixture.items} />);
    const bar = screen.getByRole('button', { name: /Montagem em campo/ });
    expect(bar).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('CT-01 · Cabine de triagem')).toBeNull();
    fireEvent.click(bar);
    expect(bar).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('CT-01 · Cabine de triagem')).toBeInTheDocument();
    fireEvent.click(bar);
    expect(screen.queryByText('CT-01 · Cabine de triagem')).toBeNull();
  });

  it('o title da barra repete a lista e etapas vazias não quebram', () => {
    render(
      <StageFunnel
        stages={[...overviewFixture.stageFunnel, { label: 'Projeto', count: 0, itemIds: [] }]}
        items={overviewFixture.items}
      />,
    );
    expect(screen.getByRole('button', { name: /Montagem em campo/ })).toHaveAttribute('title', 'CT-01 · Cabine de triagem');
    expect(screen.getByRole('button', { name: /Projeto/ })).toHaveAttribute('title', 'Nenhum equipamento');
  });
});

describe('FieldSchedule', () => {
  const view = (schedule: OverviewResponse['fieldSchedule'], today = '2027-01-05') => (
    <FieldSchedule zones={overviewFixture.zones} schedule={schedule} today={today} />
  );

  it('desenha planejado, executado, previsão e o trecho além do prazo quando a previsão passa do planejado', () => {
    const { container } = render(view([row]));
    for (const band of ['planned', 'actual', 'forecast', 'over']) {
      expect(container.querySelector(`[data-band="${band}"]`)).toBeInTheDocument();
    }
    expect(screen.getByText('Z3 · Catação')).toBeInTheDocument();
    expect(screen.getByText('Atenção')).toBeInTheDocument();
    expect(screen.getByText('término 25/01')).toBeInTheDocument();
    expect(screen.getByText('+5 d')).toBeInTheDocument();
    expect(screen.getByText('Hoje')).toBeInTheDocument();
  });

  it('previsão dentro do prazo não desenha o trecho além do prazo', () => {
    const { container } = render(
      view([{ ...row, forecastEnd: '2027-01-18', deviationDays: -2, situation: 'on_track' }]),
    );
    expect(container.querySelector('[data-band="over"]')).toBeNull();
    expect(container.querySelector('[data-band="forecast"]')).toBeInTheDocument();
  });

  it('faixa com data nula não é desenhada e nenhum atributo contém NaN', () => {
    const { container } = render(
      view([{ ...row, plannedStart: null, forecastEnd: null, deviationDays: null, situation: null }]),
    );
    expect(container.querySelector('[data-band="planned"]')).toBeNull();
    expect(container.querySelector('[data-band="actual"]')).toBeNull();
    expect(container.querySelector('[data-band="forecast"]')).toBeNull();
    expect(container.querySelector('[data-band="over"]')).toBeNull();
    expect(container.innerHTML).not.toContain('NaN');
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('sem nenhuma data mostra estado vazio', () => {
    render(view([]));
    expect(screen.getByText('O cronograma de campo aparece quando as etapas de campo forem planejadas.')).toBeInTheDocument();
  });
});
