import type { SessionUser } from '@tony/shared';
import { and, desc, eq, gt } from 'drizzle-orm';
import { isDeepStrictEqual } from 'node:util';
import type { FastifyInstance } from 'fastify';
import { changeEvents, checklistTasks, itemNotes, itemStages, photos, users } from '../db/schema.js';
import type { Db } from '../db/client.js';
import { httpError } from '../errors.js';
import { transact, type ChangeEventRow } from './changes.js';
import type { ChangeMeta } from './feed.js';
import type { Tx } from './project-data.js';
import { deleteStorageObjects, removePhoto } from './photos.js';
import { applyStagePatch } from './stages.js';
import { applyTaskPatch, removeNote, removeTask } from './tasks.js';

export const UNDO_WINDOW_MS = 60_000;

export interface HistoryRow {
  id: number;
  at: string;
  user: { id: string; name: string };
  entity: 'stage' | 'task' | 'note' | 'photo';
  field: string;
  label: string;
  before: unknown;
  after: unknown;
  revertsEventId: number | null;
}

const notFound = () => httpError(404, 'not_found', 'Não encontrado.');

function labelOf(e: { entity: string; field: string; meta: unknown }): string {
  const meta = e.meta as ChangeMeta;
  switch (e.entity) {
    case 'stage':
      return `${meta.stageName ?? 'Etapa'} · ${e.field === 'percent' ? '%' : e.field === 'forecastEnd' ? 'previsão' : e.field}`;
    case 'task':
      return `Tarefa · ${meta.taskText ?? ''}`;
    case 'note':
      return `Nota · ${meta.noteText ?? ''}`;
    default:
      return 'Foto';
  }
}

export async function listItemHistory(db: Db, itemId: string): Promise<HistoryRow[]> {
  const rows = await db
    .select({ e: changeEvents, userName: users.name })
    .from(changeEvents)
    .innerJoin(users, eq(users.id, changeEvents.userId))
    .where(eq(changeEvents.itemId, itemId))
    .orderBy(desc(changeEvents.id));
  return rows.map(({ e, userName }) => ({
    id: e.id,
    at: e.at.toISOString(),
    user: { id: e.userId, name: userName },
    entity: e.entity,
    field: e.field,
    label: labelOf(e),
    before: e.before,
    after: e.after,
    revertsEventId: e.revertsEventId,
  }));
}

const hhmm = (d: Date) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

async function loadEvent(tx: Tx, eventId: number): Promise<ChangeEventRow> {
  const [ev] = await tx.select().from(changeEvents).where(eq(changeEvents.id, eventId));
  if (!ev) throw notFound();
  return ev;
}

type Patchable = { kind: 'stage'; patch: { percent?: number; forecastEnd?: string | null } } | { kind: 'task'; patch: { done?: boolean; text?: string } };

function patchOf(ev: ChangeEventRow): Patchable | null {
  if (ev.entity === 'stage' && ev.field === 'percent') return { kind: 'stage', patch: { percent: ev.before as number } };
  if (ev.entity === 'stage' && ev.field === 'forecastEnd') return { kind: 'stage', patch: { forecastEnd: ev.before as string | null } };
  if (ev.entity === 'task' && ev.field === 'done') return { kind: 'task', patch: { done: ev.before as boolean } };
  if (ev.entity === 'task' && ev.field === 'text') return { kind: 'task', patch: { text: ev.before as string } };
  return null;
}

/** Trava a linha do registro (antes de qualquer recordChanges) e devolve o valor atual do campo. */
async function lockCurrent(tx: Tx, ev: ChangeEventRow): Promise<{ exists: boolean; value: unknown }> {
  if (ev.entity === 'stage') {
    const [s] = await tx.select().from(itemStages).where(eq(itemStages.id, ev.entityId)).for('update');
    return { exists: !!s, value: s ? (ev.field === 'percent' ? s.percent : s.forecastEnd) : undefined };
  }
  if (ev.entity === 'task') {
    const [k] = await tx.select().from(checklistTasks).where(eq(checklistTasks.id, ev.entityId)).for('update');
    return { exists: !!k, value: k ? (ev.field === 'done' ? k.done : ev.field === 'text' ? k.text : k.text) : undefined };
  }
  if (ev.entity === 'note') {
    const [n] = await tx.select().from(itemNotes).where(eq(itemNotes.id, ev.entityId)).for('update');
    return { exists: !!n, value: n?.text };
  }
  if (ev.entity === 'photo') {
    const [p] = await tx.select({ id: photos.id }).from(photos).where(eq(photos.id, ev.entityId)).for('update');
    return { exists: !!p, value: p?.id };
  }
  return { exists: false, value: undefined };
}

export async function undoEvent(app: FastifyInstance, user: SessionUser, eventId: number): Promise<{ events: ChangeEventRow[] }> {
  let photoKeys: string[] = [];
  const result = await transact(app, async (tx) => {
    const ev = await loadEvent(tx, eventId);
    if (ev.userId !== user.id) throw httpError(403, 'forbidden', 'Só quem fez a mudança pode desfazê-la.');

    const undoable =
      patchOf(ev) !== null ||
      (ev.field === 'created' && (ev.entity === 'task' || ev.entity === 'note')) ||
      (ev.entity === 'photo' && ev.field === 'added');
    if (!undoable) throw httpError(409, 'not_undoable', 'Esta mudança não pode ser desfeita. Use o histórico.');

    // Trava o registro primeiro: dois desfazeres simultâneos do mesmo evento ficam em fila.
    const current = await lockCurrent(tx, ev);

    const [already] = await tx.select({ id: changeEvents.id }).from(changeEvents).where(eq(changeEvents.revertsEventId, ev.id)).limit(1);
    if (already) throw httpError(409, 'already_undone', 'Esta mudança já foi desfeita.');
    if (app.deps.clock().getTime() - ev.at.getTime() > UNDO_WINDOW_MS) {
      throw httpError(409, 'undo_expired', 'O prazo para desfazer passou. Use o histórico.');
    }

    const created = ev.field === 'created';
    if (!current.exists) {
      throw httpError(409, 'conflict', 'Este registro já foi alterado por outra pessoa. Use o histórico para restaurar.');
    }
    // Criação: qualquer evento posterior no mesmo registro (marcar, renomear) é uma mudança de outra pessoa.
    const [later] = created
      ? await tx
          .select({ at: changeEvents.at, name: users.name })
          .from(changeEvents)
          .innerJoin(users, eq(users.id, changeEvents.userId))
          .where(and(eq(changeEvents.entityId, ev.entityId), gt(changeEvents.id, ev.id)))
          .orderBy(desc(changeEvents.id))
          .limit(1)
      : [];
    if (later || (!created && !isDeepStrictEqual(current.value, ev.after))) {
      const [last] = later
        ? [later]
        : await tx
            .select({ at: changeEvents.at, name: users.name })
            .from(changeEvents)
            .innerJoin(users, eq(users.id, changeEvents.userId))
            .where(and(eq(changeEvents.entityId, ev.entityId), eq(changeEvents.field, ev.field)))
            .orderBy(desc(changeEvents.id))
            .limit(1);
      throw httpError(
        409,
        'conflict',
        `Este valor já foi alterado por ${last?.name ?? 'outra pessoa'} às ${hhmm(last?.at ?? app.deps.clock())}. Use o histórico para restaurar.`,
      );
    }

    const opts = { revertsEventId: ev.id };
    if (ev.entity === 'photo') {
      const removed = await removePhoto(tx, app, user, ev.entityId, opts);
      photoKeys = removed.keys;
      return { events: removed.events };
    }
    if (created) {
      return ev.entity === 'task' ? removeTask(tx, app, user, ev.entityId, opts) : removeNote(tx, app, user, ev.entityId, opts);
    }
    return applyPatch(tx, app, user, ev, opts);
  });
  // Os arquivos só saem do storage depois do commit.
  await deleteStorageObjects(app, photoKeys);
  return result;
}

async function applyPatch(tx: Tx, app: FastifyInstance, user: SessionUser, ev: ChangeEventRow, opts: { revertsEventId: number }) {
  const p = patchOf(ev)!;
  const res =
    p.kind === 'stage'
      ? await applyStagePatch(tx, app, user, ev.entityId, p.patch as never, opts)
      : await applyTaskPatch(tx, app, user, ev.entityId, p.patch, opts);
  return { events: res.events };
}

export async function restoreEvent(app: FastifyInstance, user: SessionUser, eventId: number): Promise<{ events: ChangeEventRow[] }> {
  return transact(app, async (tx) => {
    const ev = await loadEvent(tx, eventId);
    if (!patchOf(ev)) throw httpError(409, 'not_restorable', 'Esta mudança não pode ser restaurada.');
    const current = await lockCurrent(tx, ev);
    if (!current.exists) throw notFound();
    return applyPatch(tx, app, user, ev, { revertsEventId: ev.id });
  });
}
