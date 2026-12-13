import { LoginBody, MeResponse, PasswordResetRequestBody, TokenPasswordBody } from '@tony/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { users } from '../db/schema.js';
import { httpError } from '../errors.js';
import { SESSION_COOKIE, clearSessionCookie, requireUser, setSessionCookie } from './plugin.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { consumeToken, sendPasswordReset } from './tokens.js';
import { createSession, deleteSession, deleteUserSessions } from './sessions.js';

const BAD_CREDENTIALS = () => httpError(401, 'bad_credentials', 'E-mail ou senha incorretos.');

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  async function startSession(reply: FastifyReply, row: typeof users.$inferSelect) {
    const token = await createSession(app.deps.db, row.id, app.deps.clock());
    setSessionCookie(app, reply, token);
    return { user: { id: row.id, orgId: row.orgId, name: row.name, email: row.email, role: row.role } };
  }

  /**
   * Consome o token, grava a senha nova e derruba as sessões antigas do usuário, numa só transação:
   * se algo falhar no meio, o link continua valendo.
   */
  async function applyTokenPassword(body: TokenPasswordBody, purpose: 'invite' | 'reset') {
    const { db, clock } = app.deps;
    const passwordHash = await hashPassword(body.password);
    return db.transaction(async (tx) => {
      const { userId } = await consumeToken(tx, body.token, purpose, clock());
      const [row] = await tx.select().from(users).where(eq(users.id, userId));
      if (!row || !row.active) throw httpError(400, 'invalid_token', 'Link inválido ou expirado.');
      await tx.update(users).set({ passwordHash }).where(eq(users.id, userId));
      await deleteUserSessions(tx, userId);
      return row;
    });
  }

  r.post(
    '/api/auth/login',
    {
      schema: { body: LoginBody, response: { 200: MeResponse } },
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '15 minutes',
          hook: 'preHandler',
          keyGenerator: (req) => {
            const email = String((req.body as { email?: unknown } | undefined)?.email ?? '');
            return `${req.ip}|${email.trim().toLowerCase()}`;
          },
        },
      },
    },
    async (request, reply) => {
      const { db, clock } = app.deps;
      const email = request.body.email.trim().toLowerCase();
      const [row] = await db.select().from(users).where(eq(sql`lower(${users.email})`, email));
      // Mesma resposta para e-mail desconhecido, inativo, sem senha ou senha errada.
      if (!row || !row.active || !row.passwordHash) throw BAD_CREDENTIALS();
      if (!(await verifyPassword(row.passwordHash, request.body.password))) throw BAD_CREDENTIALS();

      return startSession(reply, row);
    },
  );

  r.post('/api/auth/logout', { schema: { response: { 204: z.null() } } }, async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await deleteSession(app.deps.db, token);
    clearSessionCookie(app, reply);
    return reply.status(204).send(null);
  });

  r.get('/api/auth/me', { schema: { response: { 200: MeResponse } } }, async (request) => {
    return { user: requireUser(request) };
  });

  r.post(
    '/api/auth/password-reset/request',
    {
      schema: { body: PasswordResetRequestBody, response: { 204: z.null() } },
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
          hook: 'preHandler',
          keyGenerator: (req) => {
            const email = String((req.body as { email?: unknown } | undefined)?.email ?? '');
            return `${req.ip}|${email.trim().toLowerCase()}`;
          },
        },
      },
    },
    async (request, reply) => {
      const email = request.body.email.trim().toLowerCase();
      const [row] = await app.deps.db.select().from(users).where(eq(sql`lower(${users.email})`, email));
      // Sempre 204, exista o e-mail ou não.
      if (row?.active) {
        try {
          await sendPasswordReset(app.deps, row);
        } catch (err) {
          // Falha de envio não pode revelar que o e-mail existe.
          request.log.error({ err }, 'falha ao enviar e-mail de redefinição');
        }
      }
      return reply.status(204).send(null);
    },
  );

  r.post(
    '/api/auth/password-reset/confirm',
    { schema: { body: TokenPasswordBody, response: { 204: z.null() } } },
    async (request, reply) => {
      await applyTokenPassword(request.body, 'reset');
      return reply.status(204).send(null);
    },
  );

  r.post(
    '/api/auth/invite/accept',
    { schema: { body: TokenPasswordBody, response: { 200: MeResponse } } },
    async (request, reply) => {
      const row = await applyTokenPassword(request.body, 'invite');
      return startSession(reply, row);
    },
  );
}
