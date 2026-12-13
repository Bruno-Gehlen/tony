import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, server } from '../../../../test/msw';
import { ITEM, renderItemsPanel } from '../../../../test/panel';
import { adminUser, leaderUser } from '../../../../test/fixtures';

vi.mock('../../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/api')>()),
  uploadToStorage: vi.fn(),
}));
import { uploadToStorage } from '../../../lib/api';

const upload = vi.mocked(uploadToStorage);

const png = (name: string, at = Date.UTC(2026, 11, 12, 15, 0, 0)) => new File(['x'], name, { type: 'image/png', lastModified: at });

interface Calls {
  uploadUrl: unknown[];
  confirm: { id: string; body: Record<string, unknown> }[];
}

function serverFlow(opts: { confirmFails?: (id: string) => boolean } = {}): Calls {
  const calls: Calls = { uploadUrl: [], confirm: [] };
  let n = 0;
  server.use(
    http.post('/api/projects/:id/photos/upload-url', async ({ request }) => {
      calls.uploadUrl.push(await request.json());
      n += 1;
      return HttpResponse.json({ photoId: `ph-${n}`, uploadUrl: `https://storage.test/ph-${n}`, headers: { 'Content-Type': 'image/png' } });
    }),
    http.post('/api/photos/:id/confirm', async ({ request, params }) => {
      const id = String(params.id);
      calls.confirm.push({ id, body: (await request.json()) as Record<string, unknown> });
      if (opts.confirmFails?.(id)) return HttpResponse.json({ error: { code: 'x', message: 'Falha ao confirmar.' } }, { status: 500 });
      return HttpResponse.json({ photo: { id } });
    }),
  );
  return calls;
}

async function openPhotos(accept = true) {
  const user = userEvent.setup({ applyAccept: accept });
  renderItemsPanel(leaderUser);
  const input = (await screen.findByLabelText('Escolher fotos')) as HTMLInputElement;
  return { user, input };
}

describe('Fotos na gaveta', () => {
  beforeEach(() => {
    upload.mockReset().mockResolvedValue(undefined);
  });

  it('mostra a área de envio e o padrão Obra', async () => {
    await openPhotos();
    expect(screen.getByText(/Arraste fotos aqui ou toque para tirar uma foto/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Obra' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('arquivo PDF é recusado no navegador sem chamar a API', async () => {
    const calls = serverFlow();
    const { user, input } = await openPhotos(false);
    await user.upload(input, new File(['%PDF'], 'laudo.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText('Use JPG, PNG ou WebP.')).toBeInTheDocument();
    expect(calls.uploadUrl).toEqual([]);
    expect(upload).not.toHaveBeenCalled();
  });

  it('foto acima de 20 MB é recusada no navegador', async () => {
    const calls = serverFlow();
    const { user, input } = await openPhotos();
    const big = png('grande.png');
    Object.defineProperty(big, 'size', { value: 20 * 1024 * 1024 + 1 });
    await user.upload(input, big);
    expect(await screen.findByText('Foto maior que 20 MB.')).toBeInTheDocument();
    expect(calls.uploadUrl).toEqual([]);
  });

  it('envia upload-url → storage → confirm com origin site e takenAt do arquivo', async () => {
    const calls = serverFlow();
    const { user, input } = await openPhotos();
    await user.type(screen.getByLabelText('Legenda das fotos'), 'Pilar montado');
    await user.upload(input, png('a.png'));
    await waitFor(() => expect(calls.confirm).toHaveLength(1));
    expect(calls.uploadUrl).toEqual([{ itemId: ITEM, contentType: 'image/png', size: 1 }]);
    expect(upload).toHaveBeenCalledWith('https://storage.test/ph-1', { 'Content-Type': 'image/png' }, expect.any(File), expect.any(Function));
    expect(calls.confirm[0]).toEqual({
      id: 'ph-1',
      body: { origin: 'site', caption: 'Pilar montado', takenAt: '2026-12-12T15:00:00.000Z' },
    });
  });

  it('origem Fábrica vale para o lote', async () => {
    const calls = serverFlow();
    const { user, input } = await openPhotos();
    await user.click(screen.getByRole('button', { name: 'Fábrica' }));
    await user.upload(input, png('a.png'));
    await waitFor(() => expect(calls.confirm).toHaveLength(1));
    expect(calls.confirm[0]!.body.origin).toBe('factory');
  });

  it('falha no confirm: tentar de novo refaz só o confirm', async () => {
    let fail = true;
    const calls = serverFlow({ confirmFails: () => fail });
    const { user, input } = await openPhotos();
    await user.upload(input, png('a.png'));
    expect(await screen.findByText('Falha ao confirmar.')).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(screen.queryByText('Falha ao confirmar.')).not.toBeInTheDocument());
    expect(calls.confirm.map((c) => c.id)).toEqual(['ph-1', 'ph-1']);
    expect(calls.uploadUrl).toHaveLength(1);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('uma foto falha e as outras do lote seguem', async () => {
    const calls = serverFlow();
    upload.mockImplementation(async (url) => {
      if (url.endsWith('ph-1')) throw new Error('Sem conexão.');
    });
    const { user, input } = await openPhotos();
    await user.upload(input, [png('a.png'), png('b.png')]);
    await waitFor(() => expect(calls.confirm.map((c) => c.id)).toEqual(['ph-2']));
    const failed = screen.getByRole('list', { name: 'Envios' });
    expect(within(failed).getByText('Sem conexão.')).toBeInTheDocument();
    expect(within(failed).getByText(/a\.png/)).toBeInTheDocument();
    expect(within(failed).queryByText(/b\.png/)).not.toBeInTheDocument();
  });

  it('miniatura abre a foto média; excluir pede confirmação', async () => {
    const photo = { id: 'ph-9', itemId: ITEM, itemName: 'x', zoneId: null, caption: 'Vista lateral', origin: 'site', takenAt: null, thumbUrl: 'https://img.test/t.jpg', mediumUrl: 'https://img.test/m.jpg', originalUrl: 'https://img.test/o.jpg' };
    const user = userEvent.setup();
    let deleted = '';
    renderItemsPanel(adminUser);
    server.use(
      http.get('/api/projects/:id/photos', () => HttpResponse.json({ photos: [photo], nextBefore: null })),
      http.delete('/api/photos/:id', ({ params }) => {
        deleted = String(params.id);
        return HttpResponse.json({ ok: true });
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Abrir foto: Vista lateral' }));
    const dialog = screen.getByRole('dialog', { name: 'Foto' });
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', 'https://img.test/m.jpg');
    await user.click(screen.getByRole('button', { name: 'Excluir foto' }));
    expect(deleted).toBe('');
    await user.click(screen.getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(deleted).toBe('ph-9'));
  });
});
