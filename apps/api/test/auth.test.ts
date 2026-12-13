import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { organizations, users } from '../src/db/schema.js';
import { hashPassword } from '../src/auth/passwords.js';
import { createTestContext, loginAs, SENHA_TESTE, type TestContext } from './helpers.js';

const CSRF = { 'x-requested-with': 'tony' };
const DAY = 24 * 3600 * 1000;

let t: TestContext;

beforeEach(async () => {
  t = await createTestContext();
  const [org] = await t.db
    .insert(organizations)
    .values({ name: 'Fábrica', kind: 'factory' })
    .returning();
  const passwordHash = await hashPassword(SENHA_TESTE);
  await t.db.insert(users).values([
    { orgId: org!.id, name: 'Ana', email: 'ana@exemplo.com', passwordHash, role: 'admin' },
    { orgId: org!.id, name: 'Inativo', email: 'off@exemplo.com', passwordHash, role: 'leader', active: false },
  ]);
});

afterEach(async () => {
  await t?.close();
});

const login = (email: string, password: string) =>
  t.app.inject({ method: 'POST', url: '/api/auth/login', headers: CSRF, payload: { email, password } });

describe('auth', () => {
  it('login certo cria sessão e /me devolve o usuário sem hash', async () => {
    const res = await login('ana@exemplo.com', SENHA_TESTE);
    expect(res.statusCode).toBe(200);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toContain('tony_sid=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain(`Max-Age=${14 * 86400}`);
    expect(res.body).not.toContain('password');

    const headers = await loginAs(t.app, { email: 'ana@exemplo.com' });
    const me = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.email).toBe('ana@exemplo.com');
    expect(me.json().user.role).toBe('admin');
    expect(me.body).not.toContain('password');
  });

  it('e-mail com maiúsculas funciona', async () => {
    expect((await login('ANA@EXEMPLO.COM', SENHA_TESTE)).statusCode).toBe(200);
  });

  it('senha errada e usuário inativo dão a mesma resposta', async () => {
    const a = await login('ana@exemplo.com', 'errada-errada-1');
    const b = await login('off@exemplo.com', SENHA_TESTE);
    const c = await login('naoexiste@exemplo.com', SENHA_TESTE);
    for (const r of [a, b, c]) {
      expect(r.statusCode).toBe(401);
      expect(r.json()).toEqual({
        error: { code: 'bad_credentials', message: 'E-mail ou senha incorretos.' },
      });
    }
  });

  it('a 11ª tentativa em 15 min é bloqueada', async () => {
    for (let i = 0; i < 10; i++) {
      expect((await login('ana@exemplo.com', 'errada-errada-1')).statusCode).toBe(401);
    }
    const res = await login('ana@exemplo.com', 'errada-errada-1');
    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe('rate_limited');
    expect(res.json().error.message).toBe('Muitas tentativas. Tente de novo em alguns minutos.');
  });

  it('logout invalida a sessão', async () => {
    const headers = await loginAs(t.app, { email: 'ana@exemplo.com' });
    const out = await t.app.inject({ method: 'POST', url: '/api/auth/logout', headers });
    expect(out.statusCode).toBe(204);
    const me = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers });
    expect(me.statusCode).toBe(401);
    expect(me.json().error.code).toBe('unauthenticated');
  });

  it('sessão expirada não vale', async () => {
    const headers = await loginAs(t.app, { email: 'ana@exemplo.com' });
    t.clock.advance(15 * DAY);
    const me = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers });
    expect(me.statusCode).toBe(401);
  });

  it('sessão perto de vencer é renovada', async () => {
    const headers = await loginAs(t.app, { email: 'ana@exemplo.com' });
    const early = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers });
    expect(early.headers['set-cookie']).toBeUndefined();
    t.clock.advance(8 * DAY);
    const me = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers });
    expect(me.statusCode).toBe(200);
    expect(String(me.headers['set-cookie'])).toContain('tony_sid=');
    // renovada: ainda vale 10 dias depois do login original (24 d > 14 d)
    t.clock.advance(10 * DAY);
    const later = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers });
    expect(later.statusCode).toBe(200);
  });

  it('POST sem X-Requested-With é recusado', async () => {
    const headers = await loginAs(t.app, { email: 'ana@exemplo.com' });
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie: headers.cookie! },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('csrf');
    expect(res.json().error.message).toBe('Requisição recusada.');
  });
});
