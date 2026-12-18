import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { documents, items, photos, projects, users, zones } from '../src/db/schema.js';
import { seedWorld, type World } from './factories.js';
import { loginAs, createTestContext, type TestContext } from './helpers.js';

let t: TestContext;
let w: World;

beforeEach(async () => {
  t = await createTestContext();
  w = await seedWorld(t.db);
});
afterEach(async () => {
  await t?.close();
});

const req = async (
  who: { email: string },
  method: 'GET' | 'PATCH' | 'PUT' | 'POST' | 'DELETE',
  url: string,
  payload?: unknown,
) => t.app.inject({ method, url, headers: await loginAs(t.app, who), payload: payload as object });

const newUser = (over: Record<string, unknown> = {}) => ({
  orgId: w.clientA.id,
  name: 'Novo Usuário',
  email: 'novo@exemplo.com',
  role: 'client',
  ...over,
});

const newProject = (over: Record<string, unknown> = {}) => ({
  code: '0999',
  name: 'Projeto Novo',
  city: 'Cidade',
  state: 'MG',
  contractDate: '2026-12-01',
  contractDelivery: '2027-12-01',
  ...over,
});

describe('cadastros', () => {
  it('criar usuário envia convite', async () => {
    const res = await req(w.admin, 'POST', '/api/users', newUser({ jobTitle: 'Secretária' }));
    expect(res.statusCode).toBe(201);
    expect(res.json().user.hasPassword).toBe(false);
    expect(res.body).not.toContain('password_hash');
    expect(t.mail.sent).toHaveLength(1);
    expect(t.mail.sent[0]!.subject).toBe('Seu acesso ao acompanhamento da UTM');
    expect(t.mail.sent[0]!.to).toBe('novo@exemplo.com');
  });

  it('e-mail repetido → 409 email_taken (sem diferenciar maiúsculas)', async () => {
    const res = await req(w.admin, 'POST', '/api/users', newUser({ email: 'CLIENTEA@exemplo.com' }));
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toEqual({
      code: 'email_taken',
      message: 'Já existe um usuário com este e-mail.',
    });
  });

  it('papel incompatível com a organização é recusado', async () => {
    const a = await req(w.admin, 'POST', '/api/users', newUser({ role: 'leader' }));
    expect(a.statusCode).toBe(400);
    expect(a.json().error.code).toBe('invalid');
    expect(a.json().error.fields.role).toBeTruthy();
    const b = await req(w.admin, 'POST', '/api/users', newUser({ orgId: w.factory.id, role: 'client' }));
    expect(b.statusCode).toBe(400);
    expect(b.json().error.fields.role).toBeTruthy();
    expect(t.mail.sent).toHaveLength(0);
  });

  it('desativar usuário derruba a sessão dele', async () => {
    const headers = await loginAs(t.app, w.clientUserA);
    expect((await t.app.inject({ method: 'GET', url: '/api/auth/me', headers })).statusCode).toBe(200);
    const res = await req(w.admin, 'PATCH', `/api/users/${w.clientUserA.id}`, { active: false });
    expect(res.statusCode).toBe(200);
    expect((await t.app.inject({ method: 'GET', url: '/api/auth/me', headers })).statusCode).toBe(401);
  });

  it('reenviar convite manda novo e-mail', async () => {
    const created = await req(w.admin, 'POST', '/api/users', newUser());
    const res = await req(w.admin, 'POST', `/api/users/${created.json().user.id}/resend-invite`);
    expect(res.statusCode).toBe(204);
    expect(t.mail.sent).toHaveLength(2);
  });

  it('cliente e líder não acessam cadastros', async () => {
    expect((await req(w.clientUserA, 'GET', '/api/orgs')).statusCode).toBe(403);
    expect((await req(w.leader, 'GET', '/api/orgs')).statusCode).toBe(403);
    expect((await req(w.clientUserA, 'GET', `/api/users?orgId=${w.clientA.id}`)).statusCode).toBe(403);
    expect((await req(w.clientUserA, 'POST', '/api/projects', newProject())).statusCode).toBe(403);
  });

  it('admin cria e lista organizações e usuários por org', async () => {
    const created = await req(w.admin, 'POST', '/api/orgs', { name: 'Prefeitura C', kind: 'client' });
    expect(created.statusCode).toBe(201);
    const patched = await req(w.admin, 'PATCH', `/api/orgs/${created.json().org.id}`, { name: 'Prefeitura Cê' });
    expect(patched.json().org.name).toBe('Prefeitura Cê');
    const orgs = await req(w.admin, 'GET', '/api/orgs');
    expect(orgs.json().orgs).toHaveLength(4);
    const list = await req(w.admin, 'GET', `/api/users?orgId=${w.factory.id}`);
    expect(list.json().users).toHaveLength(3);
  });

  it('criar projeto: admin ok, código repetido → 409 code_taken', async () => {
    const ok = await req(w.admin, 'POST', '/api/projects', newProject());
    expect(ok.statusCode).toBe(201);
    expect(ok.json().project.code).toBe('0999');
    const dup = await req(w.admin, 'POST', '/api/projects', newProject({ code: '0427' }));
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('code_taken');
    expect(dup.json().error.message).toBe('Já existe um projeto com este código.');
  });

  it('validação do projeto: código, estado e datas', async () => {
    const bad = await req(w.admin, 'POST', '/api/projects', newProject({ code: 'a!', state: 'SPP', contractDate: '01/12/2026' }));
    expect(bad.statusCode).toBe(400);
    expect(Object.keys(bad.json().error.fields).sort()).toEqual(['code', 'contractDate', 'state']);
  });

  it('admin edita projeto', async () => {
    const res = await req(w.admin, 'PATCH', `/api/projects/${w.projectA.id}`, { name: 'Renomeado', status: 'testing' });
    expect(res.statusCode).toBe(200);
    expect(res.json().project).toMatchObject({ name: 'Renomeado', status: 'testing' });
  });

  it('excluir projeto: só admin; apaga zonas, itens, fotos, documentos e os arquivos', async () => {
    const pid = w.projectA.id;
    await t.db.insert(photos).values({
      projectId: pid,
      itemId: Object.values(w.projectA.itemIds)[0]!,
      status: 'ready',
      originalKey: `projects/${pid}/photos/x/original`,
      thumbKey: `projects/${pid}/photos/x/thumb`,
      contentType: 'image/jpeg',
      sizeBytes: 10,
      uploadedBy: w.leader.id,
    });
    const [doc] = await t.db.select().from(documents).where(eq(documents.projectId, pid));
    for (const k of [`projects/${pid}/photos/x/original`, `projects/${pid}/photos/x/thumb`, doc!.storageKey]) {
      await t.storage.put(k, Buffer.from('x'), 'application/octet-stream');
    }
    expect((await req(w.leader, 'DELETE', `/api/projects/${pid}`)).statusCode).toBe(403);
    expect((await req(w.clientUserA, 'DELETE', `/api/projects/${pid}`)).statusCode).toBe(403);

    const res = await req(w.admin, 'DELETE', `/api/projects/${pid}`);
    expect(res.statusCode).toBe(204);
    expect(await t.db.select().from(projects).where(eq(projects.id, pid))).toHaveLength(0);
    expect(await t.db.select().from(zones).where(eq(zones.projectId, pid))).toHaveLength(0);
    expect(await t.db.select().from(items).where(eq(items.projectId, pid))).toHaveLength(0);
    expect(await t.db.select().from(photos).where(eq(photos.projectId, pid))).toHaveLength(0);
    expect(await t.storage.head(`projects/${pid}/photos/x/original`)).toBeNull();
    expect(await t.storage.head(doc!.storageKey)).toBeNull();
    // o outro projeto continua
    expect((await req(w.admin, 'GET', `/api/projects/${w.projectB.id}`)).statusCode).toBe(200);
    expect((await req(w.admin, 'DELETE', `/api/projects/${pid}`)).statusCode).toBe(404);
  });

  it('PATCH projeto grava e limpa o responsável técnico', async () => {
    const url = `/api/projects/${w.projectA.id}`;
    const res = await req(w.admin, 'PATCH', url, {
      signerName: 'Ana Souza',
      signerRole: 'Engenheira responsável',
      signerRegistry: 'CREA 123456/SP',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().project).toMatchObject({
      signerName: 'Ana Souza',
      signerRole: 'Engenheira responsável',
      signerRegistry: 'CREA 123456/SP',
    });
    const cleared = await req(w.admin, 'PATCH', url, { signerName: '' });
    expect(cleared.json().project.signerName).toBeNull();
    expect(cleared.json().project.signerRole).toBe('Engenheira responsável');
    expect((await req(w.leader, 'PATCH', url, { signerName: 'X' })).statusCode).toBe(403);
    const long = await req(w.admin, 'PATCH', url, { signerName: 'a'.repeat(121) });
    expect(long.statusCode).toBe(400);
    expect(long.json().error.fields).toHaveProperty('signerName');
  });

  it('líderes e acessos validam o papel/tipo e substituem o conjunto', async () => {
    const badLeaders = await req(w.admin, 'PUT', `/api/projects/${w.projectA.id}/leaders`, {
      userIds: [w.clientUserA.id],
    });
    expect(badLeaders.statusCode).toBe(400);
    const okLeaders = await req(w.admin, 'PUT', `/api/projects/${w.projectA.id}/leaders`, {
      userIds: [w.otherLeader.id],
    });
    expect(okLeaders.statusCode).toBe(204);
    expect((await req(w.leader, 'GET', '/api/projects')).json().projects).toHaveLength(0);
    expect((await req(w.otherLeader, 'GET', '/api/projects')).json().projects).toHaveLength(1);

    const badAccess = await req(w.admin, 'PUT', `/api/projects/${w.projectA.id}/access`, {
      orgIds: [w.factory.id],
    });
    expect(badAccess.statusCode).toBe(400);
    const unknown = await req(w.admin, 'PUT', `/api/projects/${w.projectA.id}/access`, {
      orgIds: ['00000000-0000-4000-8000-000000000000'],
    });
    expect(unknown.statusCode).toBe(400);
  });
  it('detalhe do projeto lista líderes e organizações com acesso', async () => {
    const id = w.projectA.id;
    expect((await req(w.admin, 'PUT', `/api/projects/${id}/leaders`, { userIds: [w.otherLeader.id, w.leader.id] })).statusCode).toBe(204);
    expect((await req(w.admin, 'PUT', `/api/projects/${id}/access`, { orgIds: [w.clientB.id, w.clientA.id] })).statusCode).toBe(204);
    const body = (await req(w.admin, 'GET', `/api/projects/${id}`)).json();
    expect(body.leaders).toEqual([
      { id: w.leader.id, name: 'Lia Líder', email: 'leader@exemplo.com' },
      { id: w.otherLeader.id, name: 'Otto Líder', email: 'otherleader@exemplo.com' },
    ]);
    expect(body.accessOrgs).toEqual([
      { id: w.clientA.id, name: 'Prefeitura A' },
      { id: w.clientB.id, name: 'Prefeitura B' },
    ]);
  });

  it('detalhe do projeto lista só líderes ativos', async () => {
    const id = w.projectA.id;
    await req(w.admin, 'PUT', `/api/projects/${id}/leaders`, { userIds: [w.otherLeader.id, w.leader.id] });
    await t.db.update(users).set({ active: false }).where(eq(users.id, w.otherLeader.id));
    const body = (await req(w.admin, 'GET', `/api/projects/${id}`)).json();
    expect(body.leaders).toEqual([{ id: w.leader.id, name: 'Lia Líder', email: 'leader@exemplo.com' }]);
  });

  it('cliente só vê a própria organização em accessOrgs', async () => {
    const id = w.projectA.id;
    await req(w.admin, 'PUT', `/api/projects/${id}/access`, { orgIds: [w.clientA.id, w.clientB.id] });
    const body = (await req(w.clientUserA, 'GET', `/api/projects/${id}`)).json();
    expect(body.accessOrgs).toEqual([{ id: w.clientA.id, name: 'Prefeitura A' }]);
    expect(body.leaders).toEqual([{ id: w.leader.id, name: 'Lia Líder', email: 'leader@exemplo.com' }]);
  });

  it('projeto sem líderes e sem acesso devolve listas vazias', async () => {
    const id = w.projectA.id;
    await req(w.admin, 'PUT', `/api/projects/${id}/leaders`, { userIds: [] });
    await req(w.admin, 'PUT', `/api/projects/${id}/access`, { orgIds: [] });
    const body = (await req(w.admin, 'GET', `/api/projects/${id}`)).json();
    expect(body.leaders).toEqual([]);
    expect(body.accessOrgs).toEqual([]);
  });
});
