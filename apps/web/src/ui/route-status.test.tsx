import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '../router';
import { RootError } from './RouteStatus';

function Boom(): never {
  throw new Error('falhou');
}

describe('erros de rota', () => {
  it('a rota raiz tem errorElement', () => {
    expect(routes).toHaveLength(1);
    expect(routes[0]!.errorElement).toBeTruthy();
  });

  it('erro ao renderizar mostra "Algo deu errado." com link para o início', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const router = createMemoryRouter([{ path: '/', element: <Boom />, errorElement: <RootError /> }]);
    render(<RouterProvider router={router} />);
    expect(screen.getByText('Algo deu errado.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar ao início' })).toHaveAttribute('href', '/');
    spy.mockRestore();
  });
});
