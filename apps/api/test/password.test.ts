import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/passwords.js';
import { issueToken } from '../src/auth/tokens.js';
import { organizations, users } from '../src/db/schema.js';
import { sendInvite } from '../src/auth/tokens.js';
import { createTestContext, loginAs, SENHA_TESTE, type TestContext } from './helpers.js';

const CSRF = { 'x-requested-with': 'tony' };
const NOVA = 'outra-senha-forte-1';

let t: TestContext;
let userId: string;

beforeEach(async () => {
  t = await createTestContext();
  const [org] = await t.db.insert(organizations).values({ name: 'Fábrica', kind: 'factory' }).returning();
  const [u] = await t.db
    .insert(users)
    .values({
      orgId: org!.id,
      name: 'Ana',
      email: 'ana@exemplo.com',
      passwordHash: await hashPassword(SENHA_TESTE),
      role: 'admin',
    })
    .returning();
  userId = u!.id;
});

afterEach(async () => {
  await t?.close();
});

const post = (url: string, payload: unknown) =>
  t.app.inject({ method: 'POST', url, headers: CSRF, payload: payload as object });
const tokenFrom = (text: string) => /token=([\w-]+)/.exec(text)![1]!;

describe('redefinição de senha e convite', () => {
  it('pedido para e-mail desconhecido responde 204 e não envia nada', async () => {
    const res = await post('/api/auth/password-reset/request', { email: 'ninguem@exemplo.com' });
    expect(res.statusCode).toBe(204);
    expect(t.mail.sent.length).toBe(0);
  });

  it('pedido para e-mail conhecido envia link de redefinição', async () => {
    const res = await post('/api/auth/password-reset/request', { email: 'ANA@exemplo.com' });
    expect(res.statusCode).toBe(204);
    expect(t.mail.sent.length).toBe(1);
    const m = t.mail.sent[0]!;
    expect(m.to).toBe('ana@exemplo.com');
    expect(m.subject).toBe('Redefinição de senha');
    expect(m.text).toContain('http://localhost:5173/redefinir-senha?token=');
    expect(m.text).toContain('Olá, Ana.');
    expect(m.text).toContain('válido por 1 hora');
  });

  it('falha no envio continua respondendo 204', async () => {
    t.app.deps.mailer.send = async () => {
      throw new Error('smtp fora do ar');
    };
    const res = await post('/api/auth/password-reset/request', { email: 'ana@exemplo.com' });
    expect(res.statusCode).toBe(204);
  });

  it('confirmar troca a senha e derruba as sessões antigas', async () => {
    const headers = await loginAs(t.app, { email: 'ana@exemplo.com' });
    await post('/api/auth/password-reset/request', { email: 'ana@exemplo.com' });
    const token = tokenFrom(t.mail.sent[0]!.text);
    const res = await post('/api/auth/password-reset/confirm', { token, password: NOVA });
    expect(res.statusCode).toBe(204);
    const me = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers });
    expect(me.statusCode).toBe(401);
    const login = await post('/api/auth/login', { email: 'ana@exemplo.com', password: NOVA });
    expect(login.statusCode).toBe(200);
    const old = await post('/api/auth/login', { email: 'ana@exemplo.com', password: SENHA_TESTE });
    expect(old.statusCode).toBe(401);
  });

  it('token usado duas vezes ou vencido é recusado', async () => {
    await post('/api/auth/password-reset/request', { email: 'ana@exemplo.com' });
    const token = tokenFrom(t.mail.sent[0]!.text);
    expect((await post('/api/auth/password-reset/confirm', { token, password: NOVA })).statusCode).toBe(204);
    const again = await post('/api/auth/password-reset/confirm', { token, password: NOVA });
    expect(again.statusCode).toBe(400);
    expect(again.json().error).toEqual({ code: 'invalid_token', message: 'Link inválido ou expirado.' });

    await post('/api/auth/password-reset/request', { email: 'ana@exemplo.com' });
    const token2 = tokenFrom(t.mail.sent[1]!.text);
    t.clock.advance(61 * 60 * 1000);
    const late = await post('/api/auth/password-reset/confirm', { token: token2, password: NOVA });
    expect(late.statusCode).toBe(400);
    expect(late.json().error.code).toBe('invalid_token');
  });

  it('um token novo invalida o anterior do mesmo propósito', async () => {
    await post('/api/auth/password-reset/request', { email: 'ana@exemplo.com' });
    await post('/api/auth/password-reset/request', { email: 'ana@exemplo.com' });
    const [first, second] = t.mail.sent.map((m) => tokenFrom(m.text));
    expect((await post('/api/auth/password-reset/confirm', { token: first, password: NOVA })).statusCode).toBe(400);
    expect((await post('/api/auth/password-reset/confirm', { token: second, password: NOVA })).statusCode).toBe(204);
  });

  it('senha curta é recusada', async () => {
    const raw = await issueToken(t.db, userId, 'reset', t.clock.now);
    const res = await post('/api/auth/password-reset/confirm', { token: raw, password: 'curta' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('invalid');
    expect(res.json().error.fields.password).toBe('A senha precisa ter pelo menos 10 caracteres.');
  });

  it('aceitar convite define a senha e já entra', async () => {
    const [org] = await t.db.select().from(organizations);
    const [novo] = await t.db
      .insert(users)
      .values({ orgId: org!.id, name: 'Beto', email: 'beto@exemplo.com', role: 'leader' })
      .returning();
    await sendInvite(t.app.deps, { id: novo!.id, name: 'Beto', email: 'beto@exemplo.com' });
    const m = t.mail.sent[0]!;
    expect(m.subject).toBe('Seu acesso ao acompanhamento da UTM');
    expect(m.text).toContain('http://localhost:5173/criar-senha?token=');
    expect(m.text).toContain('válido por 7 dias');
    const res = await post('/api/auth/invite/accept', { token: tokenFrom(m.text), password: NOVA });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe('beto@exemplo.com');
    const cookie = String(res.headers['set-cookie']).split(';')[0]!;
    const me = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    const [row] = await t.db.select().from(users).where(eq(users.id, novo!.id));
    expect(row!.passwordHash).toBeTruthy();
  });
});
