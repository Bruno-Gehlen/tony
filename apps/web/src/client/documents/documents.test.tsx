import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import type { DocumentDto } from '@tony/shared';
import { renderClient } from '../../../test/client';
import { http, HttpResponse, server } from '../../../test/msw';

const doc = (id: string, category: DocumentDto['category'], name: string, sizeBytes = 2048): DocumentDto => ({
  id,
  name,
  category,
  contentType: 'application/pdf',
  sizeBytes,
  createdAt: '2026-12-10T15:00:00.000Z',
});

describe('documentos', () => {
  it('documentos agrupados por categoria na ordem fixa; categoria vazia some', async () => {
    renderClient('/p/0427/documentos');
    server.use(
      http.get('/api/projects/:id/documents', () =>
        HttpResponse.json({ documents: [doc('d1', 'relatorio', 'Relatório de dezembro'), doc('d2', 'contrato', 'Contrato assinado', 3 * 1024 * 1024), doc('d3', 'art', 'ART de montagem')] }),
      ),
    );
    await screen.findByText('Contrato assinado');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Contrato', 'ARTs', 'Relatórios']);
    expect(screen.queryByRole('heading', { name: 'Licenças' })).not.toBeInTheDocument();
    const contrato = screen.getByRole('list', { name: 'Contrato' });
    expect(within(contrato).getByText('3 MB')).toBeInTheDocument();
    expect(within(contrato).getByText('10/12/2026')).toBeInTheDocument();
  });

  it('Baixar aponta para /api/documents/:id/download', async () => {
    renderClient('/p/0427/documentos');
    server.use(http.get('/api/projects/:id/documents', () => HttpResponse.json({ documents: [doc('d2', 'contrato', 'Contrato assinado')] })));
    const link = await screen.findByRole('link', { name: 'Baixar Contrato assinado' });
    expect(link).toHaveAttribute('href', '/api/documents/d2/download');
  });

  it('sem documentos mostra o estado vazio', async () => {
    renderClient('/p/0427/documentos');
    expect(await screen.findByText('Nenhum documento disponível ainda.')).toBeInTheDocument();
  });
});
