import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ApiError } from '../lib/api';
import { SaveIndicator } from './SaveIndicator';

describe('SaveIndicator', () => {
  it('erro que não é de rede mostra a mensagem da API como texto visível', () => {
    render(<SaveIndicator status="error" error={new ApiError(400, 'validation', 'Use um valor entre 0 e 100.')} onRetry={() => {}} />);
    expect(screen.getByText('Use um valor entre 0 e 100.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Não salvo · Tentar de novo' })).toBeInTheDocument();
  });

  it('erro de rede mostra só o botão (a mensagem fica no title)', () => {
    const msg = 'Sem conexão. Verifique a internet e tente de novo.';
    render(<SaveIndicator status="error" error={new ApiError(0, 'network', msg)} onRetry={() => {}} />);
    expect(screen.queryByText(msg)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Não salvo · Tentar de novo' })).toHaveAttribute('title', msg);
  });
});
