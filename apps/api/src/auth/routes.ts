import { LoginBody, MeResponse } from '@tony/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { users } from '../db/schema.js';
import { httpError } from '../errors.js';
import { SESSION_COOKIE, clearSessionCookie, requireUser, setSessionCookie } from './plugin.js';
import { verifyPassword } from './passwords.js';
import { createSession, deleteSession } from './sessions.js';

const BAD_CREDENTIALS = () => httpError(401, 'bad_credentials', 'E-mail ou senha incorretos.');

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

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

      const token = await createSession(db, row.id, clock());
      setSessionCookie(app, reply, token);
      return {
        user: { id: row.id, orgId: row.orgId, name: row.name, email: row.email, role: row.role },
      };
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
}
