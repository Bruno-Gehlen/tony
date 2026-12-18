import { formatBR, type FeedItem, type SessionUser } from '@tony/shared';
import { and, asc, desc, eq, gte, inArray, lt, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { changeEvents, feedEntries, items, photos, users } from '../db/schema.js';
import type { Storage } from '../storage/storage.js';
import type { DbOrTx } from './project-data.js';

export const FEED_WINDOW_MS = 30 * 60_000;

export interface ChangeMeta {
  stageName?: string;
  stagePosition?: number;
  taskText?: string;
  noteText?: string;
}

export interface FeedEventInput {
  entity: 'stage' | 'task' | 'note' | 'photo';
  field: string;
  before: unknown;
  after: unknown;
  meta: ChangeMeta;
  /** Agrupa as mudanças do mesmo registro; sem ele, agrupa pela posição da etapa ou pelo texto da tarefa. */
  entityId?: string;
}

interface Net<T> {
  first: T;
  last: T;
  meta: ChangeMeta;
}

/** Junta por chave, guardando o primeiro `before` e o último `after` (na ordem dos eventos). */
function net(events: FeedEventInput[], keyOf: (e: FeedEventInput) => string): Map<string, Net<unknown>> {
  const out = new Map<string, Net<unknown>>();
  for (const e of events) {
    const k = keyOf(e);
    const cur = out.get(k);
    if (cur) {
      cur.last = e.after;
      cur.meta = { ...cur.meta, ...e.meta };
    } else out.set(k, { first: e.before, last: e.after, meta: { ...e.meta } });
  }
  return out;
}

const dm = (d: unknown) => (typeof d === 'string' ? formatBR(d).slice(0, 5) : '—');

/** Resumo de uma entrada do feed a partir de todos os seus eventos; mudanças que se anulam somem. */
export function buildFeedSummary(events: FeedEventInput[]): string {
  const parts: string[] = [];
  const stageKey = (e: FeedEventInput) => e.entityId ?? `${e.meta.stagePosition}:${e.meta.stageName}`;
  const byPosition = (a: Net<unknown>, b: Net<unknown>) => (a.meta.stagePosition ?? 0) - (b.meta.stagePosition ?? 0);

  const percents = [...net(events.filter((e) => e.entity === 'stage' && e.field === 'percent'), stageKey).values()]
    .filter((n) => n.first !== n.last)
    .sort(byPosition);
  for (const n of percents) parts.push(`${n.meta.stageName} ${n.first}% → ${n.last}%`);

  const forecasts = [...net(events.filter((e) => e.entity === 'stage' && e.field === 'forecastEnd'), stageKey).values()]
    .filter((n) => n.first !== n.last)
    .sort(byPosition);
  for (const n of forecasts) parts.push(`previsão ${n.meta.stageName}: ${dm(n.first)} → ${dm(n.last)}`);

  const photos = events.reduce(
    (sum, e) => (e.entity !== 'photo' ? sum : e.field === 'added' ? sum + 1 : e.field === 'removed' ? sum - 1 : sum),
    0,
  );
  if (photos > 0) parts.push(photos === 1 ? '1 foto' : `${photos} fotos`);

  const taskEvents = events.filter((e) => e.entity === 'task');
  const taskKey = (e: FeedEventInput) => e.entityId ?? e.meta.taskText ?? '';
  const done = [...net(taskEvents.filter((e) => e.field === 'done'), taskKey).values()];
  const concluded = done.filter((n) => n.first === false && n.last === true).map((n) => n.meta.taskText);
  const reopened = done.filter((n) => n.first === true && n.last === false).map((n) => n.meta.taskText);
  if (concluded.length) parts.push(`concluído: ${concluded.join(', ')}`);
  if (reopened.length) parts.push(`reaberto: ${reopened.join(', ')}`);

  const deleted = new Set(taskEvents.filter((e) => e.field === 'deleted').map(taskKey));
  const created = taskEvents
    .filter((e) => e.field === 'created' && !deleted.has(taskKey(e)))
    .map((e) => {
      const latest = [...taskEvents].reverse().find((x) => taskKey(x) === taskKey(e) && x.meta.taskText);
      return latest?.meta.taskText ?? e.meta.taskText;
    });
  if (created.length) parts.push(`nova tarefa: ${created.join(', ')}`);

  return parts.join(' · ');
}

type EventRow = typeof changeEvents.$inferSelect;

const toInput = (e: EventRow): FeedEventInput => ({
  entity: e.entity,
  field: e.field,
  before: e.before,
  after: e.after,
  meta: e.meta as ChangeMeta,
  entityId: e.entityId,
});

/**
 * Acrescenta os eventos à entrada aberta (mesmo usuário e item, `ended_at` nos últimos 30 min)
 * ou cria uma nova. Entrada sem resumo e sem nota de cliente é apagada. Devolve se o feed mudou.
 */
export async function upsertFeed(
  tx: DbOrTx,
  app: FastifyInstance,
  user: SessionUser,
  projectId: string,
  itemId: string | null,
  newEvents: EventRow[],
): Promise<boolean> {
  if (!newEvents.length) return false;
  const now = app.deps.clock();
  const [open] = await tx
    .select()
    .from(feedEntries)
    .where(
      and(
        eq(feedEntries.userId, user.id),
        itemId ? eq(feedEntries.itemId, itemId) : isNull(feedEntries.itemId),
        gte(feedEntries.endedAt, new Date(now.getTime() - FEED_WINDOW_MS)),
      ),
    )
    .orderBy(desc(feedEntries.endedAt))
    .limit(1)
    .for('update');

  const previous = open?.eventIds.length
    ? await tx.select().from(changeEvents).where(inArray(changeEvents.id, open.eventIds)).orderBy(asc(changeEvents.id))
    : [];
  const all = [...previous, ...newEvents];
  const summary = buildFeedSummary(all.map(toInput));
  const removedNotes = new Set(all.filter((e) => e.entity === 'note' && e.field === 'deleted').map((e) => e.entityId));
  const lastNote = [...all].reverse().find((e) => e.entity === 'note' && e.field === 'created' && !removedNotes.has(e.entityId));
  const clientNote = lastNote ? String(lastNote.after) : null;
  const eventIds = all.map((e) => e.id);

  if (!summary && clientNote === null) {
    if (!open) return false;
    await tx.delete(feedEntries).where(eq(feedEntries.id, open.id));
    return true;
  }
  if (open) {
    await tx.update(feedEntries).set({ summary, clientNote, eventIds, endedAt: now }).where(eq(feedEntries.id, open.id));
  } else {
    await tx
      .insert(feedEntries)
      .values({ projectId, itemId, userId: user.id, startedAt: now, endedAt: now, summary, clientNote, eventIds });
  }
  return true;
}

/** Entradas do feed do projeto, da mais nova para a mais antiga; `before` filtra por `ended_at` anterior. */
export async function listFeed(
  db: DbOrTx,
  projectId: string,
  opts: { before?: Date; limit: number; storage: Storage },
): Promise<{ feed: FeedItem[]; nextBefore: string | null }> {
  const rows = await db
    .select({ f: feedEntries, itemName: items.name, itemTag: items.tag, userName: users.name })
    .from(feedEntries)
    .leftJoin(items, eq(items.id, feedEntries.itemId))
    .innerJoin(users, eq(users.id, feedEntries.userId))
    .where(
      opts.before
        ? and(eq(feedEntries.projectId, projectId), lt(feedEntries.endedAt, opts.before))
        : eq(feedEntries.projectId, projectId),
    )
    .orderBy(desc(feedEntries.endedAt), desc(feedEntries.id))
    .limit(opts.limit + 1);
  const page = rows.slice(0, opts.limit);
  const photosByEvent = await feedPhotos(db, opts.storage, page.flatMap(({ f }) => f.eventIds));
  const feed: FeedItem[] = page.map(({ f, itemName, itemTag, userName }) => ({
    id: f.id,
    itemId: f.itemId,
    itemName,
    itemTag,
    user: { name: userName },
    startedAt: f.startedAt.toISOString(),
    endedAt: f.endedAt.toISOString(),
    summary: f.summary,
    clientNote: f.clientNote,
    photos: f.eventIds.flatMap((id) => photosByEvent.get(Number(id)) ?? []),
  }));
  return { feed, nextBefore: rows.length > opts.limit ? feed.at(-1)!.endedAt : null };
}

/** Fotos ainda existentes dos eventos `photo.added`, por id de evento. */
async function feedPhotos(db: DbOrTx, storage: Storage, eventIds: (number | string)[]) {
  const out = new Map<number, { id: string; thumbUrl: string }[]>();
  if (!eventIds.length) return out;
  const rows = await db
    .select({ eventId: changeEvents.id, photoId: photos.id, thumbKey: photos.thumbKey })
    .from(changeEvents)
    .innerJoin(photos, eq(photos.id, changeEvents.entityId))
    .where(and(inArray(changeEvents.id, eventIds.map(Number)), eq(changeEvents.entity, 'photo'), eq(changeEvents.field, 'added'), eq(photos.status, 'ready')))
    .orderBy(asc(changeEvents.id));
  for (const r of rows) {
    out.set(r.eventId, [{ id: r.photoId, thumbUrl: await storage.presignGet(r.thumbKey!) }]);
  }
  return out;
}
