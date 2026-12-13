import { createHash, randomBytes } from 'node:crypto';
import type { SessionUser } from '@tony/shared';
import { and, eq, gt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import type { DbOrTx } from '../services/project-data.js';
import { sessions, users } from '../db/schema.js';

export type { SessionUser };

export const SESSION_TTL_MS = 14 * 24 * 3600 * 1000;
export const SESSION_RENEW_BELOW_MS = 7 * 24 * 3600 * 1000;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createSession(db: Db, userId: string, now: Date): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.insert(sessions).values({
    id: hashToken(token),
    userId,
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
  });
  return token;
}

export async function lookupSession(
  db: Db,
  token: string,
  now: Date,
): Promise<{ user: SessionUser; expiresAt: Date } | null> {
  const [row] = await db
    .select({
      id: users.id,
      orgId: users.orgId,
      name: users.name,
      email: users.email,
      role: users.role,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, now), eq(users.active, true)));
  if (!row) return null;
  const { expiresAt, ...user } = row;
  return { user, expiresAt };
}

export async function findSessionUser(db: Db, token: string, now: Date): Promise<SessionUser | null> {
  return (await lookupSession(db, token, now))?.user ?? null;
}

export async function renewSession(db: Db, token: string, now: Date): Promise<void> {
  await db
    .update(sessions)
    .set({ expiresAt: new Date(now.getTime() + SESSION_TTL_MS) })
    .where(eq(sessions.id, hashToken(token)));
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
}

export async function deleteUserSessions(db: DbOrTx, userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
