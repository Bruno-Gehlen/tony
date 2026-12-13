import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectIdOf } from '../src/access/guard.js';
import { seedWorld, type World } from './factories.js';
import { loginAs, type TestContext, createTestContext } from './helpers.js';
import { ISOLATION_ROUTES } from './isolation-routes.js';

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

describe('acesso a projetos', () => {
  it('cada papel lista só os projetos que vê', async () => {
    const codes = async (who: { email: string }) =>
      ((await req(who, 'GET', '/api/projects')).json().projects as { code: string }[]).map((p) => p.code).sort();
    expect(await codes(w.admin)).toEqual(['0427', '0512']);
    expect(await codes(w.leader)).toEqual(['0427']);
    expect(await codes(w.otherLeader)).toEqual([]);
    expect(await codes(w.clientUserA)).toEqual(['0427']);
    expect(await codes(w.clientUserB)).toEqual(['0512']);
  });

  it('sem login, a lista responde 401', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/projects' });
    expect(res.statusCode).toBe(401);
  });

  it.each(ISOLATION_ROUTES)('cliente de outra prefeitura recebe 404 em %s', async (method, url) => {
    const res = await req(w.clientUserB, method, url(w), method === 'GET' ? undefined : {});
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
  });

  it.each(ISOLATION_ROUTES)('quem enxerga o projeto não recebe 404 em %s (controle positivo)', async (method, url, allowed) => {
    const path = url(w);
    expect(path).not.toContain('undefined');
    const res = await req(w[allowed ?? 'clientUserA'], method, path, method === 'GET' ? undefined : {});
    expect(res.statusCode, `${method} ${path} → ${res.body}`).not.toBe(404);
  });

  it('líder não designado também recebe 404', async () => {
    const res = await req(w.otherLeader, 'GET', `/api/projects/${w.projectA.id}`);
    expect(res.statusCode).toBe(404);
  });

  it('id malformado responde 404, não 500', async () => {
    const res = await req(w.admin, 'GET', '/api/projects/abc');
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
  });

  it('projectIdOf devolve null para id malformado ou inexistente', async () => {
    expect(await projectIdOf(t.db, 'item', 'abc')).toBeNull();
    expect(await projectIdOf(t.db, 'item', '00000000-0000-4000-8000-000000000000')).toBeNull();
    expect(await projectIdOf(t.db, 'event', 'x')).toBeNull();
    expect(await projectIdOf(t.db, 'item', w.projectA.itemIds['MR-01']!)).toBe(w.projectA.id);
    expect(await projectIdOf(t.db, 'stage', w.projectB.stageIds['MR-01:0']!)).toBe(w.projectB.id);
  });

  it('líder designado não altera dados do projeto (só admin)', async () => {
    const res = await req(w.leader, 'PATCH', `/api/projects/${w.projectA.id}`, { name: 'Novo nome' });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('forbidden');
  });

  it('cliente que vê o projeto recebe 403 (não 404) ao tentar alterá-lo', async () => {
    const res = await req(w.clientUserA, 'PATCH', `/api/projects/${w.projectA.id}`, { name: 'X' });
    expect(res.statusCode).toBe(403);
  });

  it('GET do projeto devolve projeto e zonas', async () => {
    const res = await req(w.clientUserA, 'GET', `/api/projects/${w.projectA.id}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().project.code).toBe('0427');
    expect(res.json().zones.map((z: { code: string }) => z.code)).toEqual(['Z1', 'Z3']);
  });

  it('projeto visível para duas prefeituras', async () => {
    const put = await req(w.admin, 'PUT', `/api/projects/${w.projectA.id}/access`, {
      orgIds: [w.clientA.id, w.clientB.id],
    });
    expect(put.statusCode).toBe(204);
    const res = await req(w.clientUserB, 'GET', `/api/projects/${w.projectA.id}`);
    expect(res.statusCode).toBe(200);
  });
});
