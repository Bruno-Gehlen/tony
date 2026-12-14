import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { overviewFixture } from '../../../test/fixtures';
import { Milestones } from './Milestones';

describe('Milestones', () => {
  it('marco em risco mostra ▲ "Em risco" e a data prevista', () => {
    render(<Milestones milestones={overviewFixture.milestones} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(overviewFixture.milestones.length);
    expect(items[0]).toHaveTextContent('✓ Concluído');
    expect(items[0]).toHaveTextContent('realizado 16/11/2026');
    expect(items[1]).toHaveTextContent('▲ Em risco');
    expect(items[1]).toHaveTextContent('em risco: cabine e baias');
    expect(items[1]).toHaveTextContent('previsto 12/02/2027');
  });

  it('sem marcos mostra o estado vazio', () => {
    render(<Milestones milestones={[]} />);
    expect(screen.getByText('Nenhum marco cadastrado.')).toBeInTheDocument();
  });
});
