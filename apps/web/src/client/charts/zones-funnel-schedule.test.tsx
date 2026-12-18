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

describe('StageFunnel', () => {
  it('a rampa de cores acompanha o número de barras: a primeira é a mais escura e Concluído a mais clara', () => {
    const mk = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ label: i === n - 1 ? 'Concluído' : `E${i}`, count: 1, itemIds: [] as string[] }));
    const colors = (n: number) => {
      const { container, unmount } = render(<StageFunnel stages={mk(n)} items={[]} />);
      const out = Array.from(container.querySelectorAll<HTMLElement>('[class*="funnelBar"]')).map((b) => b.style.background);
      unmount();
      return out;
    };
    const five = colors(5);
    const six = colors(6);
    expect(five).toHaveLength(5);
    expect(five.at(-1)).toBe(six.at(-1));
    expect(five[0]).toBe(six[0]);
    expect(new Set(five).size).toBe(5);
  });

  it('sem barras mostra "Nenhum equipamento cadastrado."', () => {
    render(<StageFunnel stages={[]} items={[]} />);
    expect(screen.getByText('Nenhum equipamento cadastrado.')).toBeInTheDocument();
  });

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

  it('valor fica logo após a barra e etapa vazia não desenha barra', () => {
    const { container } = render(
      <StageFunnel
        stages={[...overviewFixture.stageFunnel, { label: 'Projeto', count: 0, itemIds: [] }]}
        items={overviewFixture.items}
      />,
    );
    const rows = container.querySelectorAll('button');
    const track = rows[0]!.querySelector('span:nth-child(2)')!;
    expect(track.children[0]!.className).toMatch(/funnelBar/);
    expect(track.children[1]!.querySelector('[aria-hidden="true"]')!.textContent).toBe('1');
    const empty = rows[1]!.querySelector('span:nth-child(2)')!;
    expect(empty.children).toHaveLength(1);
    expect(empty.querySelector('[aria-hidden="true"]')!.textContent).toBe('0');
  });

  it('a contagem tem texto legível por leitor de tela ("1 equipamento"), não aria-label num span', () => {
    const { container } = render(
      <StageFunnel
        stages={[...overviewFixture.stageFunnel, { label: 'Projeto', count: 0, itemIds: [] }]}
        items={overviewFixture.items}
      />,
    );
    expect(screen.getByRole('button', { name: 'Montagem em campo, 1 equipamento' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Projeto, 0 equipamentos' })).toBeInTheDocument();
    expect(container.querySelector('span[aria-label]')).toBeNull();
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

  it('mostra as datas da linha como texto visível e no aria-label', () => {
    render(view([row]));
    expect(screen.getByText('Planejado 23/12–20/01 · Executado desde 28/12')).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAccessibleName(/Planejado 23\/12–20\/01 · Executado desde 28\/12/);
  });

  it('omite da linha de datas as partes com data nula', () => {
    render(view([{ ...row, actualStart: null }]));
    expect(screen.getByText('Planejado 23/12–20/01')).toBeInTheDocument();
  });

  it('rótulos do eixo são HTML (legíveis no celular), com Hoje à parte', () => {
    const { container } = render(view([row]));
    const today = screen.getByText('Hoje');
    expect(today.tagName).toBe('SPAN');
    expect(container.querySelector('svg text')).toBeNull();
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
