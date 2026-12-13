import type { SessionUser } from '@tony/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { checklistTasks, itemNotes, items } from '../db/schema.js';
import { httpError } from '../errors.js';
import { recordChanges, transact, type ChangeEventRow } from './changes.js';
import type { Tx } from './project-data.js';

export type TaskRow = typeof checklistTasks.$inferSelect;
export type NoteRow = typeof itemNotes.$inferSelect;

const notFound = () => httpError(404, 'not_found', 'Não encontrado.');

async function projectOfItem(tx: Tx, itemId: string): Promise<string> {
  const [it] = await tx.select({ p: items.projectId }).from(items).where(eq(items.id, itemId));
  if (!it) throw notFound();
  return it.p;
}

async function lockTask(tx: Tx, taskId: string): Promise<{ task: TaskRow; projectId: string }> {
  const [found] = await tx
    .select({ task: checklistTasks, projectId: items.projectId })
    .from(checklistTasks)
    .innerJoin(items, eq(items.id, checklistTasks.itemId))
    .where(eq(checklistTasks.id, taskId))
    .for('update', { of: checklistTasks });
  if (!found) throw notFound();
  return found;
}

export async function createTask(
  app: FastifyInstance,
  user: SessionUser,
  itemId: string,
  body: { text: string },
): Promise<{ task: TaskRow; events: ChangeEventRow[] }> {
  return transact(app, async (tx) => {
    const projectId = await projectOfItem(tx, itemId);
    const [m] = await tx
      .select({ n: sql<number>`coalesce(max(${checklistTasks.position}), -1) + 1` })
      .from(checklistTasks)
      .where(eq(checklistTasks.itemId, itemId));
    const [task] = await tx
      .insert(checklistTasks)
      .values({ itemId, text: body.text, position: Number(m!.n), createdBy: user.id })
      .returning();
    const events = await recordChanges(tx, app, user, projectId, [
      { itemId, entity: 'task', entityId: task!.id, field: 'created', before: null, after: task!.text, meta: { taskText: task!.text } },
    ]);
    return { task: task!, events };
  });
}

export async function updateTask(
  app: FastifyInstance,
  user: SessionUser,
  taskId: string,
  patch: { done?: boolean; text?: string },
  opts: { revertsEventId?: number } = {},
): Promise<{ task: TaskRow; events: ChangeEventRow[] }> {
  return transact(app, async (tx) => {
    const { task, projectId } = await lockTask(tx, taskId);
    const set: Partial<TaskRow> = {};
    if (patch.text !== undefined) set.text = patch.text;
    if (patch.done !== undefined && patch.done !== task.done) {
      set.done = patch.done;
      set.doneAt = patch.done ? app.deps.clock() : null;
      set.doneBy = patch.done ? user.id : null;
    }
    const [updated] = Object.keys(set).length
      ? await tx.update(checklistTasks).set(set).where(eq(checklistTasks.id, taskId)).returning()
      : [task];
    const meta = { taskText: updated!.text };
    const changes = [];
    if (patch.text !== undefined) {
      changes.push({ itemId: task.itemId, entity: 'task' as const, entityId: taskId, field: 'text', before: task.text, after: patch.text, meta });
    }
    if (patch.done !== undefined) {
      changes.push({ itemId: task.itemId, entity: 'task' as const, entityId: taskId, field: 'done', before: task.done, after: patch.done, meta });
    }
    const events = await recordChanges(tx, app, user, projectId, changes, opts);
    return { task: updated!, events };
  });
}

export async function deleteTask(
  app: FastifyInstance,
  user: SessionUser,
  taskId: string,
  _body: Record<string, never> = {},
): Promise<{ events: ChangeEventRow[] }> {
  return transact(app, async (tx) => {
    const { task, projectId } = await lockTask(tx, taskId);
    await tx.delete(checklistTasks).where(eq(checklistTasks.id, taskId));
    const events = await recordChanges(tx, app, user, projectId, [
      { itemId: task.itemId, entity: 'task', entityId: taskId, field: 'deleted', before: { text: task.text, done: task.done, position: task.position }, after: null, meta: { taskText: task.text } },
    ]);
    return { events };
  });
}

export async function createNote(
  app: FastifyInstance,
  user: SessionUser,
  itemId: string,
  body: { text: string; visibility: 'client' | 'internal' },
): Promise<{ note: NoteRow; events: ChangeEventRow[] }> {
  return transact(app, async (tx) => {
    const projectId = await projectOfItem(tx, itemId);
    const [note] = await tx
      .insert(itemNotes)
      .values({ itemId, text: body.text, visibility: body.visibility, authorId: user.id, createdAt: app.deps.clock() })
      .returning();
    const events = await recordChanges(
      tx,
      app,
      user,
      projectId,
      [{ itemId, entity: 'note', entityId: note!.id, field: 'created', before: null, after: note!.text, meta: { noteText: note!.text } }],
      { audience: body.visibility === 'internal' ? 'internal' : 'all' },
    );
    return { note: note!, events };
  });
}
