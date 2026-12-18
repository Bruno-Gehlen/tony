import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { documents } from '../src/db/schema.js';
import type { RealtimeEvent } from '../src/realtime/bus.js';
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

const req = async (who: { email: string }, method: 'GET' | 'POST' | 'DELETE', url: string, payload?: unknown) =>
  t.app.inject({ method, url, headers: await loginAs(t.app, who), payload: payload as object });

const PDF = 'application/pdf';
const uploadUrl = (body: Record<string, unknown>, who: { email: string } = w.leader) =>
  req(who, 'POST', `/api/projects/${w.projectA.id}/documents/upload-url`, body);

describe('documentos', () => {
  it('enviar, listar e baixar', async () => {
    const published: RealtimeEvent[] = [];
    t.bus.subscribe(w.projectA.id, (e) => published.push(e));
    const res = await uploadUrl({ name: 'ART 123.pdf', category: 'art', contentType: PDF, size: 2048 });
    expect(res.statusCode, res.body).toBe(201);
    const { documentId } = res.json();
    expect(res.json().uploadUrl.startsWith('memory://')).toBe(true);
    const [pending] = await t.db.select().from(documents).where(eq(documents.id, documentId));
    expect(pending!.status).toBe('pending');
    await t.storage.put(pending!.storageKey, Buffer.alloc(2048, 1), PDF);

    const ok = await req(w.leader, 'POST', `/api/documents/${documentId}/confirm`);
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().document).toMatchObject({ id: documentId, name: 'ART 123.pdf', category: 'art', contentType: PDF, sizeBytes: 2048 });
    expect(published).toContainEqual({ type: 'documents', audience: 'all' });
    expect((await req(w.leader, 'POST', `/api/documents/${documentId}/confirm`)).statusCode).toBe(200);

    const list = (await req(w.clientUserA, 'GET', `/api/projects/${w.projectA.id}/documents`)).json();
    expect(list.documents.map((d: { name: string }) => d.name).sort()).toEqual(['ART 123.pdf', 'Contrato.pdf']);

    const dl = await req(w.clientUserA, 'GET', `/api/documents/${documentId}/download`);
    expect(dl.statusCode).toBe(302);
    expect(dl.headers.location).toBe(`memory://${pending!.storageKey}?download=ART%20123.pdf`);
  });

  it('formato não aceito → 415', async () => {
    const res = await uploadUrl({ name: 'a.exe', category: 'outro', contentType: 'application/x-msdownload', size: 10 });
    expect(res.statusCode).toBe(415);
    expect(res.json().error).toEqual({ code: 'unsupported_type', message: 'Formato não aceito.' });
  });

  it('acima de 25 MB → 413', async () => {
    const res = await uploadUrl({ name: 'a.pdf', category: 'outro', contentType: PDF, size: 25 * 1024 * 1024 + 1 });
    expect(res.statusCode).toBe(413);
    expect(res.json().error.code).toBe('too_large');
  });

  it('confirmar sem ter enviado → 400 upload_missing', async () => {
    const { documentId } = (await uploadUrl({ name: 'a.pdf', category: 'outro', contentType: PDF, size: 10 })).json();
    const res = await req(w.leader, 'POST', `/api/documents/${documentId}/confirm`);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('upload_missing');
  });

  it('documento pendente não aparece na lista nem baixa', async () => {
    const { documentId } = (await uploadUrl({ name: 'a.pdf', category: 'outro', contentType: PDF, size: 10 })).json();
    const list = (await req(w.leader, 'GET', `/api/projects/${w.projectA.id}/documents`)).json();
    expect(list.documents).toHaveLength(1);
    expect((await req(w.leader, 'GET', `/api/documents/${documentId}/download`)).statusCode).toBe(404);
  });

  it('cliente não envia (403) e apagar remove o arquivo', async () => {
    expect((await uploadUrl({ name: 'a.pdf', category: 'outro', contentType: PDF, size: 10 }, w.clientUserA)).statusCode).toBe(403);
    const [seed] = await t.db.select().from(documents).where(eq(documents.id, w.projectA.documentId));
    await t.storage.put(seed!.storageKey, Buffer.from('x'), PDF);
    expect((await req(w.clientUserA, 'DELETE', `/api/documents/${seed!.id}`)).statusCode).toBe(403);
    const res = await req(w.leader, 'DELETE', `/api/documents/${seed!.id}`);
    expect(res.statusCode).toBe(200);
    expect(await t.db.select().from(documents).where(eq(documents.id, seed!.id))).toHaveLength(0);
    expect(await t.storage.head(seed!.storageKey)).toBeNull();
  });
});
