import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { overviewFixture } from '../../../test/fixtures';
import { ProjectGantt } from './ProjectGantt';

const TODAY = '2026-12-30';

describe('ProjectGantt', () => {
  it('uma linha por etapa com %, início e término; régua por mês e marcos do contrato', () => {
    render(<ProjectGantt overview={overviewFixture} today={TODAY} />);
    const table = screen.getByRole('table');
    for (const name of ['Projeto', 'Fabricação', 'Transporte', 'Montagem em campo', 'Testes']) {
      expect(within(table).getByRole('button', { name: new RegExp(name) })).toBeInTheDocument();
    }
    // Montagem em andamento (60%), prevista além do planejado: término mostra a previsão e o atraso.
    const montagem = within(table).getByRole('button', { name: /Montagem em campo/ }).closest('tr')!;
    expect(within(montagem).getByText('60%')).toBeInTheDocument();
    expect(within(montagem).getByText('23/12/2026')).toBeInTheDocument();
    expect(within(montagem).getByText('18/01/2027')).toBeInTheDocument();
    expect(within(montagem).getByText(/Atenção \+5 d/)).toBeInTheDocument();
    // Meses da régua: o primeiro leva o ano, janeiro também.
    expect(within(table).getByText('out/26')).toBeInTheDocument();
    expect(within(table).getByText('jan/27')).toBeInTheDocument();
    expect(within(table).getByText('Hoje')).toBeInTheDocument();
    expect(within(table).getByText('Início da montagem em campo')).toBeInTheDocument();
    expect(within(table).getByText('! Em risco')).toBeInTheDocument();
  });

  it('abre só a etapa em andamento; o clique abre e fecha as outras', async () => {
    const user = userEvent.setup();
    render(<ProjectGantt overview={overviewFixture} today={TODAY} onZone={() => {}} />);
    const montagem = screen.getByRole('button', { name: /Montagem em campo/ });
    const projeto = screen.getByRole('button', { name: /Projeto/ });
    expect(montagem).toHaveAttribute('aria-expanded', 'true');
    expect(projeto).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('button', { name: 'Z3 · Catação' })).toHaveLength(1);
    await user.click(projeto);
    expect(projeto).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('button', { name: 'Z3 · Catação' })).toHaveLength(2);
  });

  it('clicar no setor avisa a tela com o id da zona', async () => {
    const user = userEvent.setup();
    const onZone = vi.fn();
    render(<ProjectGantt overview={overviewFixture} today={TODAY} onZone={onZone} />);
    await user.click(screen.getByRole('button', { name: 'Z3 · Catação' }));
    expect(onZone).toHaveBeenCalledWith('zone-z3');
  });

  it('sem itens nem marcos mostra o aviso', () => {
    render(<ProjectGantt overview={{ ...overviewFixture, items: [], milestones: [] }} today={TODAY} />);
    expect(screen.getByText(/O cronograma aparece quando/)).toBeInTheDocument();
  });
});
