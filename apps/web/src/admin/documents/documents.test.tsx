import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DocumentDto } from '@tony/shared';
import { http, HttpResponse, server } from '../../../test/msw';
import { renderProjectTab } from '../../../test/panel';
import { leaderUser } from '../../../test/fixtures';

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  uploadToStorage: vi.fn(),
}));
import { uploadToStorage } from '../../lib/api';

const upload = vi.mocked(uploadToStorage);

const doc = (over: Partial<DocumentDto>): DocumentDto => ({
  id: 'd-1',
  name: 'Contrato assinado',
  category: 'contrato',
  contentType: 'application/pdf',
  sizeBytes: 2048,
  createdAt: '2026-12-10T12:00:00.000Z',
  ...over,
});

function setup(initial: DocumentDto[] = [doc({})]) {
  let docs = initial;
  const calls = { uploadUrl: [] as unknown[], confirm: [] as string[], del: [] as string[] };
  server.use(
    http.get('/api/projects/:id/documents', () => HttpResponse.json({ documents: docs })),
    http.post('/api/projects/:id/documents/upload-url', async ({ request }) => {
      calls.uploadUrl.push(await request.json());
      return HttpResponse.json({ documentId: 'd-new', uploadUrl: 'https://storage.test/d-new', headers: { 'Content-Type': 'application/pdf' } });
    }),
    http.post('/api/documents/:id/confirm', ({ params }) => {
      calls.confirm.push(String(params.id));
      docs = [...docs, doc({ id: 'd-new', name: 'Manual de operação', category: 'manual' })];
      return HttpResponse.json({ document: docs.at(-1) });
    }),
    http.delete('/api/documents/:id', ({ params }) => {
      calls.del.push(String(params.id));
      return HttpResponse.json({ ok: true });
    }),
  );
  return calls;
}

describe('Aba Documentos', () => {
  beforeEach(() => {
    upload.mockReset().mockResolvedValue(undefined);
  });

  it('lista por categoria com tamanho e Baixar apontando para /api/documents/:id/download', async () => {
    setup();
    renderProjectTab(leaderUser, 'documentos');
    expect(await screen.findByText('Contrato assinado')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Contrato' })).toBeInTheDocument();
    expect(screen.getByText(/^2 KB · enviado em 10\/12\/2026$/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Baixar' })).toHaveAttribute('href', '/api/documents/d-1/download');
  });

  it('documento .exe é recusado no navegador', async () => {
    const calls = setup();
    const user = userEvent.setup({ applyAccept: false });
    renderProjectTab(leaderUser, 'documentos');
    await user.click(await screen.findByRole('button', { name: 'Enviar documento' }));
    await user.upload(screen.getByLabelText('Arquivo'), new File(['MZ'], 'setup.exe', { type: 'application/x-msdownload' }));
    expect(await screen.findByText('Tipo de arquivo não aceito.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    expect(calls.uploadUrl).toEqual([]);
  });

  it('arquivo acima de 100 MB é recusado', async () => {
    setup();
    const user = userEvent.setup();
    renderProjectTab(leaderUser, 'documentos');
    await user.click(await screen.findByRole('button', { name: 'Enviar documento' }));
    const big = new File(['x'], 'grande.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 100 * 1024 * 1024 + 1 });
    await user.upload(screen.getByLabelText('Arquivo'), big);
    expect(await screen.findByText('Arquivo maior que 100 MB.')).toBeInTheDocument();
  });

  it('envio de documento faz upload-url → storage → confirm e a lista atualiza', async () => {
    const calls = setup();
    const user = userEvent.setup();
    renderProjectTab(leaderUser, 'documentos');
    await user.click(await screen.findByRole('button', { name: 'Enviar documento' }));
    const file = new File(['%PDF'], 'Manual de operação.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByLabelText('Arquivo'), file);
    expect(screen.getByLabelText('Nome')).toHaveValue('Manual de operação');
    await user.selectOptions(screen.getByLabelText('Categoria'), 'manual');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText('Manual de operação')).toBeInTheDocument();
    expect(calls.uploadUrl).toEqual([{ name: 'Manual de operação', category: 'manual', contentType: 'application/pdf', size: file.size }]);
    expect(upload).toHaveBeenCalledWith('https://storage.test/d-new', { 'Content-Type': 'application/pdf' }, file, expect.any(Function));
    expect(calls.confirm).toEqual(['d-new']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('exclui depois de confirmar', async () => {
    const calls = setup();
    const user = userEvent.setup();
    renderProjectTab(leaderUser, 'documentos');
    const item = (await screen.findByText('Contrato assinado')).closest('li')!;
    await user.click(within(item).getByRole('button', { name: 'Excluir' }));
    expect(calls.del).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Excluir documento' }));
    await waitFor(() => expect(calls.del).toEqual(['d-1']));
  });
});
