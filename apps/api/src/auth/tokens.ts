import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { AppDeps } from '../app.js';
import type { Db } from '../db/client.js';
import type { DbOrTx } from '../services/project-data.js';
import { authTokens } from '../db/schema.js';
import { httpError } from '../errors.js';

export type TokenPurpose = 'invite' | 'reset';

const TTL_MS: Record<TokenPurpose, number> = {
  invite: 7 * 24 * 3600 * 1000,
  reset: 3600 * 1000,
};

const hashToken = (raw: string) => createHash('sha256').update(raw).digest('hex');

/** Emite um token novo e invalida os anteriores, ainda não usados, do mesmo propósito. */
export async function issueToken(
  db: Db,
  userId: string,
  purpose: TokenPurpose,
  now: Date,
): Promise<string> {
  const raw = randomBytes(32).toString('base64url');
  await db.transaction(async (tx) => {
    await tx
      .delete(authTokens)
      .where(and(eq(authTokens.userId, userId), eq(authTokens.purpose, purpose), isNull(authTokens.usedAt)));
    await tx.insert(authTokens).values({
      id: hashToken(raw),
      userId,
      purpose,
      expiresAt: new Date(now.getTime() + TTL_MS[purpose]),
    });
  });
  return raw;
}

/** Marca o token como usado (uma única vez) e devolve o dono. */
export async function consumeToken(
  db: DbOrTx,
  raw: string,
  purpose: TokenPurpose,
  now: Date,
): Promise<{ userId: string }> {
  const [row] = await db
    .update(authTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(authTokens.id, hashToken(raw)),
        eq(authTokens.purpose, purpose),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, now),
      ),
    )
    .returning({ userId: authTokens.userId });
  if (!row) throw httpError(400, 'invalid_token', 'Link inválido ou expirado.');
  return { userId: row.userId };
}

export async function sendInvite(
  deps: AppDeps,
  user: { id: string; name: string; email: string },
): Promise<void> {
  const now = (deps.clock ?? (() => new Date()))();
  const token = await issueToken(deps.db, user.id, 'invite', now);
  await deps.mailer!.send({
    to: user.email,
    subject: 'Seu acesso ao acompanhamento da UTM',
    text: `Olá, ${user.name}.

Você recebeu acesso à plataforma de acompanhamento da obra da UTM. Para criar sua senha, abra o link abaixo (válido por 7 dias):

${deps.config.webOrigin}/criar-senha?token=${token}
`,
  });
}

export async function sendPasswordReset(
  deps: AppDeps,
  user: { id: string; name: string; email: string },
): Promise<void> {
  const now = (deps.clock ?? (() => new Date()))();
  const token = await issueToken(deps.db, user.id, 'reset', now);
  await deps.mailer!.send({
    to: user.email,
    subject: 'Redefinição de senha',
    text: `Olá, ${user.name}.

Para criar uma nova senha, abra o link abaixo (válido por 1 hora):

${deps.config.webOrigin}/redefinir-senha?token=${token}

Se você não pediu, ignore este e-mail.
`,
  });
}
