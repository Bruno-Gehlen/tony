import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, server } from '../../../test/msw';
import { renderProjectTab } from '../../../test/panel';
import { leaderUser } from '../../../test/fixtures';

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  uploadToStorage: vi.fn(),
}));
import { uploadToStorage } from '../../lib/api';

describe('Aba Fotos do projeto', () => {
  beforeEach(() => {
    vi.mocked(uploadToStorage).mockReset().mockResolvedValue(undefined);
  });

  it('envia foto sem peça: upload-url sem itemId e lista sem filtro de item', async () => {
    const uploadBodies: Record<string, unknown>[] = [];
    const listUrls: string[] = [];
    server.use(
      http.get('/api/projects/:id/photos', ({ request }) => {
        listUrls.push(request.url);
        return HttpResponse.json({ photos: [] });
      }),
      http.post('/api/projects/:id/photos/upload-url', async ({ request }) => {
        uploadBodies.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json({ photoId: 'ph-1', uploadUrl: 'https://storage.test/ph-1', headers: { 'Content-Type': 'image/png' } });
      }),
      http.post('/api/photos/:id/confirm', ({ params }) => HttpResponse.json({ photo: { id: params.id } })),
    );
    const user = userEvent.setup();
    renderProjectTab(leaderUser, 'fotos');

    expect(await screen.findByRole('heading', { name: 'Fotos' })).toBeInTheDocument();
    const input = (await screen.findByLabelText('Escolher fotos')) as HTMLInputElement;
    await user.upload(input, new File(['x'], 'obra.png', { type: 'image/png' }));

    await waitFor(() => expect(uploadBodies).toHaveLength(1));
    expect(uploadBodies[0]).not.toHaveProperty('itemId');
    expect(uploadBodies[0]).toMatchObject({ contentType: 'image/png' });
    await waitFor(() => expect(vi.mocked(uploadToStorage)).toHaveBeenCalledTimes(1));
    expect(listUrls.length).toBeGreaterThan(0);
    expect(listUrls.every((u) => !u.includes('itemId'))).toBe(true);
  });
});

describe('Editar foto', () => {
  it('abre a foto, muda legenda e origem e salva com PATCH', async () => {
    const photo = {
      id: 'ph-9',
      itemId: null,
      itemName: null,
      zoneId: null,
      caption: 'Antiga',
      origin: 'site' as const,
      takenAt: '2026-12-10T12:00:00.000Z',
      thumbUrl: '/t.webp',
      mediumUrl: '/m.webp',
      originalUrl: '/o.jpg',
    };
    const patches: Record<string, unknown>[] = [];
    server.use(
      http.get('/api/projects/:id/photos', () => HttpResponse.json({ photos: [photo], nextBefore: null })),
      http.patch('/api/photos/:id', async ({ request }) => {
        patches.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json({ photo: { ...photo, caption: 'Silo 1 montado', origin: 'factory' } });
      }),
    );
    const user = userEvent.setup();
    renderProjectTab(leaderUser, 'fotos');

    await user.click(await screen.findByRole('button', { name: 'Abrir foto: Antiga' }));
    const save = screen.getByRole('button', { name: 'Salvar' });
    expect(save).toBeDisabled();
    const input = screen.getByLabelText('Legenda da foto');
    await user.clear(input);
    await user.type(input, 'Silo 1 montado');
    await user.click(within(screen.getByRole('group', { name: 'Origem da foto' })).getByRole('button', { name: 'Fábrica' }));
    await user.click(save);

    await waitFor(() => expect(patches).toEqual([{ caption: 'Silo 1 montado', origin: 'factory' }]));
    await waitFor(() => expect(screen.queryByLabelText('Legenda da foto')).not.toBeInTheDocument());
  });
});

describe('Editar data da foto', () => {
  it('trocar a data envia takenAt ao meio-dia de Brasília', async () => {
    const photo = {
      id: 'ph-8',
      itemId: null,
      itemName: null,
      zoneId: null,
      caption: 'Galpão',
      origin: 'site' as const,
      takenAt: '2026-12-18T15:00:00.000Z',
      thumbUrl: '/t.webp',
      mediumUrl: '/m.webp',
      originalUrl: '/o.jpg',
    };
    const patches: Record<string, unknown>[] = [];
    server.use(
      http.get('/api/projects/:id/photos', () => HttpResponse.json({ photos: [photo], nextBefore: null })),
      http.patch('/api/photos/:id', async ({ request }) => {
        patches.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json({ photo });
      }),
    );
    const user = userEvent.setup();
    renderProjectTab(leaderUser, 'fotos');

    await user.click(await screen.findByRole('button', { name: 'Abrir foto: Galpão' }));
    const date = screen.getByLabelText('Data da foto');
    expect(date).toHaveValue('2026-12-18');
    await user.clear(date);
    await user.type(date, '2026-11-03');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() =>
      expect(patches).toEqual([{ caption: 'Galpão', origin: 'site', takenAt: '2026-11-03T12:00:00-03:00' }]),
    );
  });
});
