import {
  EventsResponse,
  NoteCreate,
  NoteResponse,
  StagePatch,
  StagePatchResponse,
  TaskCreate,
  TaskPatch,
  TaskResponse,
  todayInSaoPaulo,
  type SessionUser,
} from '@tony/shared';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loadProject, projectIdOf, type ResourceKind } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';
import { httpError } from '../errors.js';
import type { ChangeEventRow } from '../services/changes.js';
import { itemSummaryOf } from '../services/project-data.js';
import { updateStage, type StageRow } from '../services/stages.js';
import { createNote, createTask, deleteTask, updateTask, type NoteRow, type TaskRow } from '../services/tasks.js';

const IdParams = z.object({ id: z.string() });

const eventsOut = (rows: ChangeEventRow[]) => rows.map((e) => ({ id: e.id, field: e.field, before: e.before, after: e.after }));

const stageOut = (s: StageRow) => ({
  id: s.id,
  itemId: s.itemId,
  position: s.position,
  name: s.name,
  weight: s.weight,
  percent: s.percent,
  plannedStart: s.plannedStart,
  plannedEnd: s.plannedEnd,
  forecastEnd: s.forecastEnd,
  actualStart: s.actualStart,
  actualEnd: s.actualEnd,
});

const taskOut = (t: TaskRow) => ({
  id: t.id,
  itemId: t.itemId,
  text: t.text,
  done: t.done,
  doneAt: t.doneAt ? t.doneAt.toISOString() : null,
  position: t.position,
});

const noteOut = (n: NoteRow) => ({
  id: n.id,
  itemId: n.itemId,
  text: n.text,
  visibility: n.visibility,
  authorId: n.authorId,
  createdAt: n.createdAt.toISOString(),
});

export async function editingRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db } = app.deps;

  /** Dono do recurso com acesso de escrita; recurso invisível ou inexistente responde 404. */
  const authorize = async (user: SessionUser, kind: ResourceKind, id: string): Promise<string> => {
    const projectId = await projectIdOf(db, kind, id);
    if (!projectId) throw httpError(404, 'not_found', 'Não encontrado.');
    await loadProject(app, user, projectId, 'write');
    return projectId;
  };

  r.patch(
    '/api/stages/:id',
    { schema: { params: IdParams, body: StagePatch, response: { 200: StagePatchResponse } } },
    async (request) => {
      const user = requireUser(request);
      await authorize(user, 'stage', request.params.id);
      const { stage, events, projectId } = await updateStage(app, user, request.params.id, request.body);
      const item = await itemSummaryOf(db, projectId, stage.itemId, todayInSaoPaulo(app.deps.clock()));
      return { stage: stageOut(stage), item, events: eventsOut(events) };
    },
  );

  r.post(
    '/api/items/:id/tasks',
    { schema: { params: IdParams, body: TaskCreate, response: { 201: TaskResponse } } },
    async (request, reply) => {
      const user = requireUser(request);
      await authorize(user, 'item', request.params.id);
      const { task, events } = await createTask(app, user, request.params.id, request.body);
      return reply.status(201).send({ task: taskOut(task), events: eventsOut(events) });
    },
  );

  r.patch(
    '/api/tasks/:id',
    { schema: { params: IdParams, body: TaskPatch, response: { 200: TaskResponse } } },
    async (request) => {
      const user = requireUser(request);
      await authorize(user, 'task', request.params.id);
      const { task, events } = await updateTask(app, user, request.params.id, request.body);
      return { task: taskOut(task), events: eventsOut(events) };
    },
  );

  r.delete(
    '/api/tasks/:id',
    { schema: { params: IdParams, response: { 200: EventsResponse } } },
    async (request) => {
      const user = requireUser(request);
      await authorize(user, 'task', request.params.id);
      const { events } = await deleteTask(app, user, request.params.id);
      return { events: eventsOut(events) };
    },
  );

  r.post(
    '/api/items/:id/notes',
    { schema: { params: IdParams, body: NoteCreate, response: { 201: NoteResponse } } },
    async (request, reply) => {
      const user = requireUser(request);
      await authorize(user, 'item', request.params.id);
      const { note, events } = await createNote(app, user, request.params.id, request.body);
      return reply.status(201).send({ note: noteOut(note), events: eventsOut(events) });
    },
  );
}
