import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createDb } from '../src/db/client.js';
import { users } from '../src/db/schema.js';
import { createPgBus } from '../src/realtime/pg-bus.js';
import type { Bus } from '../src/realtime/bus.js';
import { seedWorld, type World } from './factories.js';
import { createTestContext, loginAs, SENHA_TESTE, testConfig, type TestContext } from './helpers.js';

const CSRF = { 'x-requested-with': 'tony' };

let t: TestContext;
let w: World;

beforeEach(async () => {
  t = await createTestContext();
  w = await seedWorld(t.db);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await t?.close();
});

const raw = (method: 'POST' | 'DELETE', url: string, contentType: string, payload: string, extra: Record<string, string> = {}) =>
  t.app.inject({ method, url, headers: { ...CSRF, ...extra, 'content-type': contentType }, payload });

describe('corpo de requisição inválido (I1)', () => {
  it('JSON malformado responde 400', async () => {
    const res = await raw('POST', '/api/auth/login', 'application/json', '{bad');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: { code: 'invalid', message: 'Corpo da requisição inválido.' } });
  });

  it('corpo JSON vazio em rota com corpo responde 400 de validação', async () => {
    const res = await raw('POST', '/api/auth/login', 'application/json', '');
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('invalid');
  });

  it('corpo JSON vazio em rota sem corpo funciona (fetch que sempre manda Content-Type)', async () => {
    const headers = await loginAs(t.app, w.admin);
    const res = await raw('DELETE', `/api/pendings/${w.projectA.pendingId}`, 'application/json', '', headers);
    expect(res.statusCode).toBe(204);
  });

  it('corpo acima de 1 MB responde 413', async () => {
    const big = JSON.stringify({ email: 'a@b.com', password: 'x'.repeat(1_100_000) });
    const res = await raw('POST', '/api/auth/login', 'application/json', big);
    expect(res.statusCode).toBe(413);
    expect(res.json()).toEqual({ error: { code: 'too_large', message: 'Envio grande demais.' } });
  });

  it('tipo de conteúdo desconhecido responde 415', async () => {
    const res = await raw('POST', '/api/auth/login', 'application/xml', '<a/>');
    expect(res.statusCode).toBe(415);
    expect(res.json()).toEqual({ error: { code: 'unsupported_type', message: 'Tipo de conteúdo não suportado.' } });
  });

  it('valor fora do intervalo do banco responde 400, não 500', async () => {
    const headers = await loginAs(t.app, w.admin);
    const zone = (await t.app.inject({ method: 'GET', url: `/api/projects/${w.projectA.id}`, headers })).json().zones[0];
    const res = await t.app.inject({ method: 'PATCH', url: `/api/zones/${zone.id}`, headers, payload: { position: 3_000_000_000 } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: { code: 'invalid', message: 'Dados inválidos.' } });
  });
});

describe('proxy reverso (I3)', () => {
  it('TRUST_PROXY: desligado por padrão; aceita true ou lista de IPs/CIDR; recusa número de saltos', () => {
    const base = { DATABASE_URL: 'postgres://x' };
    expect(loadConfig(base).trustProxy).toBe(false);
    expect(loadConfig({ ...base, TRUST_PROXY: 'false' }).trustProxy).toBe(false);
    expect(loadConfig({ ...base, TRUST_PROXY: 'true' }).trustProxy).toBe(true);
    expect(() => loadConfig({ ...base, TRUST_PROXY: '1' })).toThrow(/TRUST_PROXY/);
    expect(loadConfig({ ...base, TRUST_PROXY: '10.0.0.0/8, 127.0.0.1' }).trustProxy).toBe('10.0.0.0/8,127.0.0.1');
  });

  it('com trustProxy, o limite de login conta por IP real do cliente', async () => {
    const app = await buildApp({ config: { ...testConfig, trustProxy: '127.0.0.1' }, db: t.db });
    try {
      const login = (ip: string) =>
        app.inject({
          method: 'POST',
          url: '/api/auth/login',
          headers: { ...CSRF, 'x-forwarded-for': ip },
          payload: { email: 'admin@exemplo.com', password: 'errada-errada-1' },
        });
      for (let i = 0; i < 10; i++) expect((await login('203.0.113.1')).statusCode).toBe(401);
      expect((await login('203.0.113.1')).statusCode).toBe(429);
      expect((await login('203.0.113.2')).statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });
});

describe('tamanho de e-mail e senha no login (I4)', () => {
  it('e-mail longo é recusado antes de virar chave do limitador', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: CSRF,
      payload: { email: `${'a'.repeat(300)}@x.com`, password: 'x' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields.email).toBe('E-mail inválido.');
    const reset = await t.app.inject({
      method: 'POST',
      url: '/api/auth/password-reset/request',
      headers: CSRF,
      payload: { email: `${'a'.repeat(300)}@x.com` },
    });
    expect(reset.statusCode).toBe(400);
  });
});

describe('tempo real é best-effort (I5)', () => {
  const failing = (): Bus => ({
    publish: async () => {
      throw new Error('pg_notify fora do ar');
    },
    subscribe: () => () => {},
    close: async () => {},
  });

  it('falha ao publicar não derruba zona, marco, pendência nem importação já gravados', async () => {
    (t.app.deps as { bus: Bus }).bus = failing();
    const headers = await loginAs(t.app, w.admin);
    const zone = await t.app.inject({
      method: 'POST',
      url: `/api/projects/${w.projectA.id}/zones`,
      headers,
      payload: { code: 'Z9', name: 'Nova' },
    });
    expect(zone.statusCode).toBe(201);
    const ms = await t.app.inject({ method: 'PATCH', url: `/api/milestones/${w.projectA.milestoneId}`, headers, payload: { note: 'x' } });
    expect(ms.statusCode).toBe(200);
    const pend = await t.app.inject({
      method: 'POST',
      url: `/api/projects/${w.projectA.id}/pendings`,
      headers,
      payload: { title: 'Água', owner: 'Prefeitura', dueDate: '2027-01-10' },
    });
    expect(pend.statusCode).toBe(201);

    const boundary = '----tonoboundary';
    const csv = 'Tag,Item,Etapa,Peso,Início planejado,Fim planejado\nCT-01,x,Montagem em campo,40,01/01/2027,30/01/2027\n';
    const body = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="p.csv"\r\nContent-Type: application/octet-stream\r\n\r\n${csv}\r\n--${boundary}--\r\n`,
    );
    const imp = await t.app.inject({
      method: 'POST',
      url: `/api/projects/${w.projectA.id}/planning/import?apply=1`,
      headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });
    expect(imp.statusCode).toBe(200);
  });

  it('o bus do Postgres engole e registra a falha do pg_notify', async () => {
    const errors: string[] = [];
    const bus = await createPgBus(testConfig.databaseUrl, { log: { error: (m) => errors.push(m) } });
    try {
      // payload acima de 8000 bytes: o pg_notify falha
      await expect(bus.publish(w.projectA.id, { type: 'item', itemId: 'x'.repeat(9000), audience: 'all' })).resolves.toBeUndefined();
      expect(errors).toEqual(['falha ao publicar evento']);
    } finally {
      await bus.close();
    }
  });
});

describe('pool do banco (I6)', () => {
  it('erro em conexão ociosa é registrado e não derruba o processo', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { pool } = createDb(testConfig.databaseUrl);
    try {
      expect(() => pool.emit('error', new Error('conexão encerrada pelo servidor'))).not.toThrow();
      expect(spy).toHaveBeenCalledWith('[db] erro em conexão ociosa:', 'conexão encerrada pelo servidor');
    } finally {
      await pool.end();
    }
  });
});

describe('convite e administração (M11, M12)', () => {
  it('aceitar convite é atômico: falha depois de consumir não queima o link', async () => {
    const headers = await loginAs(t.app, w.admin);
    const created = await t.app.inject({
      method: 'POST',
      url: '/api/users',
      headers,
      payload: { orgId: w.factory.id, name: 'Novo', email: 'novo@exemplo.com', role: 'leader' },
    });
    expect(created.statusCode).toBe(201);
    const token = /token=([\w-]+)/.exec(t.mail.sent.at(-1)!.text)![1]!;
    await t.db.update(users).set({ active: false }).where(eq(users.email, 'novo@exemplo.com'));
    const accept = () =>
      t.app.inject({ method: 'POST', url: '/api/auth/invite/accept', headers: CSRF, payload: { token, password: SENHA_TESTE } });
    expect((await accept()).statusCode).toBe(400);
    await t.db.update(users).set({ active: true }).where(eq(users.email, 'novo@exemplo.com'));
    expect((await accept()).statusCode).toBe(200);
  });

  it('admin não desativa a própria conta', async () => {
    const headers = await loginAs(t.app, w.admin);
    const res = await t.app.inject({ method: 'PATCH', url: `/api/users/${w.admin.id}`, headers, payload: { active: false } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toEqual({ code: 'self_deactivate', message: 'Você não pode desativar a própria conta.' });
    const other = await t.app.inject({ method: 'PATCH', url: `/api/users/${w.leader.id}`, headers, payload: { active: false } });
    expect(other.statusCode).toBe(200);
  });
});
