import cookie from '@fastify/cookie';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { httpError } from '../errors.js';
import { SESSION_RENEW_BELOW_MS, SESSION_TTL_MS, lookupSession, renewSession, type SessionUser } from './sessions.js';

export const SESSION_COOKIE = 'tony_sid';

declare module 'fastify' {
  interface FastifyRequest {
    user: SessionUser | null;
  }
}

export function setSessionCookie(app: FastifyInstance, reply: FastifyReply, token: string): void {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: app.deps.config.cookieSecure,
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export function clearSessionCookie(app: FastifyInstance, reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: app.deps.config.cookieSecure,
  });
}

export function requireUser(request: FastifyRequest): SessionUser {
  if (!request.user) throw httpError(401, 'unauthenticated', 'Faça login para continuar.');
  return request.user;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const authPlugin = fp(async (app: FastifyInstance) => {
  await app.register(cookie);
  app.decorateRequest('user', null);

  // CSRF: toda requisição que muda estado precisa do cabeçalho customizado.
  app.addHook('onRequest', async (request) => {
    if (SAFE_METHODS.has(request.method)) return;
    if (request.headers['x-requested-with'] !== 'tony') {
      throw httpError(403, 'csrf', 'Requisição recusada.');
    }
  });

  app.addHook('onRequest', async (request, reply) => {
    request.user = null;
    const token = request.cookies[SESSION_COOKIE];
    if (!token) return;
    const now = app.deps.clock();
    const found = await lookupSession(app.deps.db, token, now);
    if (!found) return;
    request.user = found.user;
    if (found.expiresAt.getTime() - now.getTime() < SESSION_RENEW_BELOW_MS) {
      await renewSession(app.deps.db, token, now);
      setSessionCookie(app, reply, token);
    }
  });
});
