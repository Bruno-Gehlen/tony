import { todayInSaoPaulo, type SessionUser } from '@tony/shared';
import { isDeepStrictEqual } from 'node:util';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { changeEvents } from '../db/schema.js';
import type { RealtimeEvent } from '../realtime/bus.js';
import { upsertFeed, type ChangeMeta } from './feed.js';
import type { Tx } from './project-data.js';
import { upsertTodaySnapshots } from './snapshots.js';

export type ChangeEventRow = typeof changeEvents.$inferSelect;

export interface ChangeInput {
  itemId: string | null;
  entity: 'stage' | 'task' | 'note' | 'photo';
  entityId: string;
  field: string;
  before: unknown;
  after: unknown;
  meta?: ChangeMeta;
}

interface Pending {
  projectId: string;
  event: RealtimeEvent;
}

const pendingByTx = new WeakMap<Tx, Pending[]>();

/**
 * Roda `fn` numa transação e, só depois do commit, publica no bus o que `recordChanges` acumulou.
 * Se a transação falhar, nada é publicado.
 */
export async function transact<T>(app: FastifyInstance, fn: (tx: Tx) => Promise<T>): Promise<T> {
  let pending: Pending[] = [];
  const result = await app.deps.db.transaction(async (tx) => {
    pending = [];
    pendingByTx.set(tx, pending);
    return fn(tx);
  });
  const seen = new Set<string>();
  for (const p of pending) {
    const key = JSON.stringify([p.projectId, p.event]);
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      await app.deps.bus.publish(p.projectId, p.event);
    } catch (err) {
      // a gravação já foi confirmada; falha no aviso em tempo real não pode virar erro para o usuário
      app.log.error({ err }, 'falha ao publicar evento de tempo real');
    }
  }
  return result;
}

/** Agenda um aviso de tempo real que só sai depois do commit de `transact`. */
export function publishAfterCommit(tx: Tx, projectId: string, event: RealtimeEvent): void {
  const pending = pendingByTx.get(tx);
  if (!pending) throw new Error('publishAfterCommit precisa rodar dentro de transact().');
  pending.push({ projectId, event });
}

/**
 * Único caminho de gravação de mudanças de item: descarta as que não mudam nada, grava os eventos
 * (só inserção), atualiza o feed (exceto audiência interna) e o snapshot do dia, e agenda o aviso
 * de tempo real para depois do commit. Precisa rodar dentro de `transact`. Toma um lock por projeto
 * (até o fim da transação) antes de ler feed e snapshot.
 */
export async function recordChanges(
  tx: Tx,
  app: FastifyInstance,
  user: SessionUser,
  projectId: string,
  changes: ChangeInput[],
  opts: { revertsEventId?: number; audience?: 'all' | 'internal' } = {},
): Promise<ChangeEventRow[]> {
  const pending = pendingByTx.get(tx);
  if (!pending) throw new Error('recordChanges precisa rodar dentro de transact().');
  const audience = opts.audience ?? 'all';
  const real = changes.filter((c) => !isDeepStrictEqual(c.before, c.after));
  if (!real.length) return [];

  // Serializa as mudanças do projeto: feed e snapshot do dia são lidos e regravados por inteiro,
  // então duas transações simultâneas não podem calcular cada uma a partir da sua própria visão.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'project:' + projectId}))`);

  const at = app.deps.clock();
  const rows = await tx
    .insert(changeEvents)
    .values(
      real.map((c) => ({
        projectId,
        itemId: c.itemId,
        entity: c.entity,
        entityId: c.entityId,
        field: c.field,
        before: c.before ?? null,
        after: c.after ?? null,
        meta: c.meta ?? {},
        userId: user.id,
        at,
        revertsEventId: opts.revertsEventId ?? null,
      })),
    )
    .returning();

  const itemIds = [...new Set(rows.map((r) => r.itemId))];
  let feedChanged = false;
  if (audience !== 'internal') {
    for (const itemId of itemIds) {
      if (!itemId) continue;
      const mine = rows.filter((r) => r.itemId === itemId);
      if (await upsertFeed(tx, app, user, projectId, itemId, mine)) feedChanged = true;
    }
  }
  await upsertTodaySnapshots(tx, projectId, todayInSaoPaulo(at));

  for (const itemId of itemIds) {
    if (itemId) pending.push({ projectId, event: { type: 'item', itemId, audience } });
  }
  if (feedChanged) pending.push({ projectId, event: { type: 'feed', audience: 'all' } });
  return rows;
}
