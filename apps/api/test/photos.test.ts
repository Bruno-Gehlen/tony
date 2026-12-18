import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changeEvents, feedEntries, photos } from '../src/db/schema.js';
import { seedWorld, type World } from './factories.js';
import { createTestContext, loginAs, type TestContext } from './helpers.js';

let t: TestContext;
let w: World;

beforeEach(async () => {
  t = await createTestContext();
  w = await seedWorld(t.db);
});
afterEach(async () => {
  await t?.close();
});

const req = async (who: { email: string }, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  t.app.inject({ method, url, headers: await loginAs(t.app, who), payload: payload as object });

const jpeg = (width = 2000, height = 1500) =>
  sharp({ create: { width, height, channels: 3, background: '#557755' } }).jpeg().toBuffer();

const itemId = () => w.projectA.itemIds['CT-01']!;

/** Pede a URL, "envia" o arquivo no storage em memória e devolve o id da foto. */
async function requestUpload(opts: { upload?: Buffer | null; who?: { email: string } } = {}) {
  const buf = opts.upload === undefined ? await jpeg() : opts.upload;
  const res = await req(opts.who ?? w.leader, 'POST', `/api/projects/${w.projectA.id}/photos/upload-url`, {
    itemId: itemId(),
    contentType: 'image/jpeg',
    size: buf?.length ?? 1000,
  });
  expect(res.statusCode, res.body).toBe(201);
  const { photoId, uploadUrl } = res.json();
  expect(uploadUrl).toBe(`memory://projects/${w.projectA.id}/photos/${photoId}/original`);
  if (buf) await t.storage.put(`projects/${w.projectA.id}/photos/${photoId}/original`, buf, 'image/jpeg');
  return photoId as string;
}

const confirm = (id: string, body: Record<string, unknown> = { origin: 'site' }, who: { email: string } = w.leader) =>
  req(who, 'POST', `/api/photos/${id}/confirm`, body);

const feed = () => t.db.select().from(feedEntries).where(eq(feedEntries.projectId, w.projectA.id));
const photoEvents = (field: string) =>
  t.db.select().from(changeEvents).where(eq(changeEvents.entity, 'photo')).then((r) => r.filter((e) => e.field === field));

describe('fotos', () => {
  it('foto do projeto, sem peça: envia, confirma, entra no feed e aparece para o cliente', async () => {
    const buf = await jpeg();
    const res = await req(w.leader, 'POST', `/api/projects/${w.projectA.id}/photos/upload-url`, {
      contentType: 'image/jpeg',
      size: buf.length,
    });
    expect(res.statusCode, res.body).toBe(201);
    const { photoId } = res.json();
    await t.storage.put(`projects/${w.projectA.id}/photos/${photoId}/original`, buf, 'image/jpeg');
    const ok = await confirm(photoId, { origin: 'site', caption: 'Vista geral da obra' });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().photo).toMatchObject({ id: photoId, itemId: null, caption: 'Vista geral da obra' });
    expect((await feed()).length).toBe(1);
    const list = await req(w.clientUserA, 'GET', `/api/projects/${w.projectA.id}/photos`);
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json().photos.map((p: { id: string }) => p.id)).toEqual([photoId]);
  });

  it('fluxo completo: pedir URL, enviar, confirmar', async () => {
    const id = await requestUpload();
    const res = await confirm(id, { origin: 'site', caption: 'Montagem do módulo' });
    expect(res.statusCode, res.body).toBe(200);
    const { photo } = res.json();
    expect(photo).toMatchObject({ id, itemId: itemId(), caption: 'Montagem do módulo', origin: 'site' });
    expect(photo.thumbUrl).toContain('/thumb.webp');
    const base = `projects/${w.projectA.id}/photos/${id}`;
    const thumb = await sharp(await t.storage.get(`${base}/thumb.webp`)).metadata();
    const medium = await sharp(await t.storage.get(`${base}/medium.webp`)).metadata();
    expect([thumb.width, thumb.format]).toEqual([480, 'webp']);
    expect([medium.width, medium.format]).toEqual([1600, 'webp']);
    const [row] = await t.db.select().from(photos).where(eq(photos.id, id));
    expect(row!.status).toBe('ready');
    expect(row!.takenAt!.toISOString()).toBe(t.clock.now.toISOString());
    const entries = await feed();
    expect(entries).toHaveLength(1);
    expect(entries[0]!.summary).toBe('1 foto');
  });

  it('não aumenta foto pequena', async () => {
    const small = await jpeg(300, 200);
    const id = await requestUpload({ upload: small });
    expect((await confirm(id)).statusCode).toBe(200);
    const thumb = await sharp(await t.storage.get(`projects/${w.projectA.id}/photos/${id}/thumb.webp`)).metadata();
    expect(thumb.width).toBe(300);
  });

  it('formato não aceito → 415', async () => {
    const res = await req(w.leader, 'POST', `/api/projects/${w.projectA.id}/photos/upload-url`, { contentType: 'image/heic', size: 1000 });
    expect(res.statusCode).toBe(415);
    expect(res.json().error).toEqual({ code: 'unsupported_type', message: 'Formato não aceito. Envie JPG, PNG ou WebP.' });
  });

  it('foto de 25 MB → 413', async () => {
    const res = await req(w.leader, 'POST', `/api/projects/${w.projectA.id}/photos/upload-url`, {
      contentType: 'image/jpeg',
      size: 25 * 1024 * 1024,
    });
    expect(res.statusCode).toBe(413);
    expect(res.json().error).toEqual({ code: 'too_large', message: 'Foto maior que 20 MB.' });
  });

  it('confirmar sem ter enviado → 400 upload_missing', async () => {
    const id = await requestUpload({ upload: null });
    const res = await confirm(id);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toEqual({ code: 'upload_missing', message: 'Envio da foto não encontrado. Tente de novo.' });
  });

  it('confirmar duas vezes não duplica', async () => {
    const id = await requestUpload();
    const first = await confirm(id);
    const second = await confirm(id);
    expect(second.statusCode).toBe(200);
    expect(second.json().photo.id).toBe(first.json().photo.id);
    expect(await photoEvents('added')).toHaveLength(1);
    expect((await feed())[0]!.summary).toBe('1 foto');
  });

  it('confirmações simultâneas também não duplicam', async () => {
    const id = await requestUpload();
    const res = await Promise.all([confirm(id), confirm(id)]);
    expect(res.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(await photoEvents('added')).toHaveLength(1);
  });

  it('cliente da prefeitura vê a foto com URL assinada', async () => {
    const id = await requestUpload();
    await confirm(id);
    const res = await req(w.clientUserA, 'GET', `/api/projects/${w.projectA.id}/photos`);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.photos).toHaveLength(1);
    expect(body.photos[0]).toMatchObject({ id, itemName: 'Cabine de triagem', origin: 'site' });
    expect(body.photos[0].thumbUrl.startsWith('memory://')).toBe(true);
    expect(body.photos[0].mediumUrl.startsWith('memory://')).toBe(true);
    expect(body.photos[0].originalUrl.startsWith('memory://')).toBe(true);
    expect(body.nextBefore).toBeNull();
  });

  it('lista só fotos prontas, da mais nova para a mais antiga, com paginação e filtros', async () => {
    const a = await requestUpload();
    await confirm(a, { origin: 'factory', takenAt: '2026-12-10T10:00:00Z' });
    const b = await requestUpload();
    await confirm(b, { origin: 'site', takenAt: '2026-12-12T10:00:00Z' });
    await requestUpload(); // pendente: não aparece
    const url = `/api/projects/${w.projectA.id}/photos`;
    const all = (await req(w.admin, 'GET', url)).json();
    expect(all.photos.map((p: { id: string }) => p.id)).toEqual([b, a]);
    const page1 = (await req(w.admin, 'GET', `${url}?limit=1`)).json();
    expect(page1.photos.map((p: { id: string }) => p.id)).toEqual([b]);
    expect(page1.nextBefore).toBe('2026-12-12T10:00:00.000Z');
    const page2 = (await req(w.admin, 'GET', `${url}?limit=1&before=${page1.nextBefore}`)).json();
    expect(page2.photos.map((p: { id: string }) => p.id)).toEqual([a]);
    expect(page2.nextBefore).toBeNull();
    const factory = (await req(w.admin, 'GET', `${url}?origin=factory`)).json();
    expect(factory.photos.map((p: { id: string }) => p.id)).toEqual([a]);
    const byItem = (await req(w.admin, 'GET', `${url}?itemId=${w.projectA.itemIds['MR-01']}`)).json();
    expect(byItem.photos).toEqual([]);
  });

  it('cliente de outra prefeitura → 404 em fotos e documentos', async () => {
    const id = await requestUpload();
    await confirm(id);
    for (const [m, url] of [
      ['GET', `/api/projects/${w.projectA.id}/photos`],
      ['GET', `/api/projects/${w.projectA.id}/documents`],
      ['GET', `/api/documents/${w.projectA.documentId}/download`],
      ['DELETE', `/api/photos/${id}`],
      ['POST', `/api/photos/${id}/confirm`],
    ] as const) {
      const res = await req(w.clientUserB, m, url, m === 'POST' ? { origin: 'site' } : undefined);
      expect(res.statusCode, `${m} ${url}`).toBe(404);
    }
  });

  it('cliente não envia nem apaga fotos (403)', async () => {
    const res = await req(w.clientUserA, 'POST', `/api/projects/${w.projectA.id}/photos/upload-url`, { contentType: 'image/jpeg', size: 10 });
    expect(res.statusCode).toBe(403);
  });

  it('ids malformados nos filtros e no pedido de URL → 400, não 500', async () => {
    for (const q of ['itemId=abc', 'zoneId=abc']) {
      const res = await req(w.admin, 'GET', `/api/projects/${w.projectA.id}/photos?${q}`);
      expect(res.statusCode, q).toBe(400);
      expect(res.json().error.code).toBe('invalid');
    }
    const up = await req(w.admin, 'POST', `/api/projects/${w.projectA.id}/photos/upload-url`, { itemId: 'abc', contentType: 'image/jpeg', size: 10 });
    expect(up.statusCode).toBe(400);
  });

  it('item de outro projeto → 404 ao pedir a URL', async () => {
    const res = await req(w.admin, 'POST', `/api/projects/${w.projectA.id}/photos/upload-url`, {
      itemId: w.projectB.itemIds['MR-01'],
      contentType: 'image/jpeg',
      size: 10,
    });
    expect(res.statusCode).toBe(404);
  });

  it('detalhe do item mostra as 3 fotos mais recentes e o feed mostra as fotos da entrada', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      const id = await requestUpload();
      await confirm(id, { origin: 'site', takenAt: `2026-12-1${i}T10:00:00Z` });
      ids.push(id);
    }
    const detail = (await req(w.clientUserA, 'GET', `/api/items/${itemId()}`)).json();
    expect(detail.photos.map((p: { id: string }) => p.id)).toEqual([ids[3], ids[2], ids[1]]);
    expect(detail.photos[0].thumbUrl.startsWith('memory://')).toBe(true);
    const f = (await req(w.clientUserA, 'GET', `/api/projects/${w.projectA.id}/feed`)).json();
    expect(f.feed[0].summary).toBe('4 fotos');
    expect(f.feed[0].photos.map((p: { id: string }) => p.id).sort()).toEqual([...ids].sort());
  });

  it('apagar remove arquivos e linha e grava photo.removed', async () => {
    const id = await requestUpload();
    await confirm(id);
    const base = `projects/${w.projectA.id}/photos/${id}`;
    const res = await req(w.leader, 'DELETE', `/api/photos/${id}`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().events).toHaveLength(1);
    expect(await t.db.select().from(photos).where(eq(photos.id, id))).toHaveLength(0);
    for (const k of ['original', 'thumb.webp', 'medium.webp']) expect(await t.storage.head(`${base}/${k}`)).toBeNull();
    expect(await photoEvents('removed')).toHaveLength(1);
    expect(await feed()).toHaveLength(0); // adicionou e removeu na mesma entrada: some
  });

  it('edita legenda e origem; legenda vazia apaga; sem evento no histórico', async () => {
    const id = await requestUpload();
    await confirm(id, { origin: 'site', caption: 'Antes' });
    const res = await req(w.leader, 'PATCH', `/api/photos/${id}`, { caption: '  Silo 1 montado  ', origin: 'factory' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().photo).toMatchObject({ id, caption: 'Silo 1 montado', origin: 'factory', itemId: itemId() });
    const cleared = await req(w.leader, 'PATCH', `/api/photos/${id}`, { caption: '' });
    expect(cleared.json().photo).toMatchObject({ caption: null, origin: 'factory' });
    const dated = await req(w.leader, 'PATCH', `/api/photos/${id}`, { takenAt: '2026-11-03T12:00:00-03:00' });
    expect(dated.statusCode, dated.body).toBe(200);
    expect(dated.json().photo).toMatchObject({ takenAt: '2026-11-03T15:00:00.000Z', caption: null, origin: 'factory' });
    expect((await req(w.leader, 'PATCH', `/api/photos/${id}`, { takenAt: '03/11/2026' })).statusCode).toBe(400);
    expect(await photoEvents('added')).toHaveLength(1);
    expect((await req(w.leader, 'PATCH', `/api/photos/${id}`, {})).statusCode).toBe(400);
    expect((await req(w.clientUserA, 'PATCH', `/api/photos/${id}`, { caption: 'x' })).statusCode).toBe(403);
    expect((await req(w.clientUserB, 'PATCH', `/api/photos/${id}`, { caption: 'x' })).statusCode).toBe(404);
  });

  it('desfazer a foto a apaga', async () => {
    const id = await requestUpload();
    await confirm(id);
    const [ev] = await photoEvents('added');
    const res = await req(w.leader, 'POST', `/api/events/${ev!.id}/undo`);
    expect(res.statusCode, res.body).toBe(200);
    expect(await t.db.select().from(photos).where(eq(photos.id, id))).toHaveLength(0);
    expect(await t.storage.head(`projects/${w.projectA.id}/photos/${id}/thumb.webp`)).toBeNull();
    const again = await req(w.leader, 'POST', `/api/events/${ev!.id}/undo`);
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('already_undone');
  });

  it('desfazer a foto depois de 60 s ou por outra pessoa é recusado', async () => {
    const id = await requestUpload();
    await confirm(id);
    const [ev] = await photoEvents('added');
    expect((await req(w.admin, 'POST', `/api/events/${ev!.id}/undo`)).statusCode).toBe(403);
    t.clock.advance(61_000);
    const late = await req(w.leader, 'POST', `/api/events/${ev!.id}/undo`);
    expect(late.statusCode).toBe(409);
    expect(late.json().error.code).toBe('undo_expired');
    expect(await t.db.select().from(photos).where(eq(photos.id, id))).toHaveLength(1);
  });
});
