import {
  PROJECT_STATUS_LABEL,
  summarizeProject,
  todayInSaoPaulo,
  type ItemDetailResponse,
  type ItemKind,
  type ItemSummary,
  type OverviewItem,
  type OverviewResponse,
  type SessionUser,
} from '@tony/shared';
import { and, asc, desc, eq, inArray, max } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { loadProject, projectIdOf } from '../access/guard.js';
import { changeEvents, checklistTasks, clientPendings, itemNotes, users } from '../db/schema.js';
import { httpError } from '../errors.js';
import { curvePoints, loadProjectSnapshots } from './curve.js';
import { listFeed } from './feed.js';
import { latestItemPhotos } from './photos.js';
import { computeKpis, fieldSchedule, milestoneStatus, pendingFlags, stageFunnel } from './kpis.js';
import { loadProjectCalc, type DbOrTx, type ProjectCalcRows } from './project-data.js';

const OVERVIEW_FEED_SIZE = 10;

/** `at` mais recente dos eventos de cada item do projeto. */
async function lastChangeByItem(db: DbOrTx, projectId: string): Promise<Map<string, Date>> {
  const rows = await db
    .select({ itemId: changeEvents.itemId, at: max(changeEvents.at) })
    .from(changeEvents)
    .where(eq(changeEvents.projectId, projectId))
    .groupBy(changeEvents.itemId);
  const out = new Map<string, Date>();
  for (const r of rows) if (r.itemId && r.at) out.set(r.itemId, new Date(r.at));
  return out;
}

async function lastChangeOfProject(db: DbOrTx, projectId: string): Promise<Date | null> {
  const [row] = await db.select({ at: max(changeEvents.at) }).from(changeEvents).where(eq(changeEvents.projectId, projectId));
  return row?.at ? new Date(row.at) : null;
}

function itemRow(
  rows: ProjectCalcRows,
  itemId: string,
  summary: ItemSummary,
  updatedAt: Date | undefined,
): OverviewItem {
  const it = rows.items.find((i) => i.id === itemId)!;
  const stages = rows.stages.filter((s) => s.itemId === itemId);
  return {
    id: it.id,
    zoneId: it.zoneId,
    tag: it.tag,
    name: it.name,
    kind: it.kind as ItemKind,
    weight: it.weight,
    position: it.position,
    updatedAt: updatedAt ? updatedAt.toISOString() : null,
    currentStageName: summary.currentStage === null ? null : (stages[summary.currentStage]?.name ?? null),
    percent: summary.percent,
    plannedPercent: summary.plannedPercent,
    currentStage: summary.currentStage,
    visual: summary.visual,
    forecastEnd: summary.forecastEnd,
    deviationDays: summary.deviationDays,
    situation: summary.situation,
    stages: stages.map((s) => ({
      id: s.id,
      name: s.name,
      position: s.position,
      weight: s.weight,
      percent: s.percent,
      plannedStart: s.plannedStart,
      plannedEnd: s.plannedEnd,
      forecastEnd: s.forecastEnd,
      actualStart: s.actualStart,
      actualEnd: s.actualEnd,
      isField: s.isField,
      visual: s.visual as OverviewItem['stages'][number]['visual'],
    })),
  };
}

/** Visão geral do projeto (tela do cliente e planilha). Projeto invisível para o usuário: 404. */
export async function buildOverview(app: FastifyInstance, user: SessionUser, projectId: string): Promise<OverviewResponse> {
  await loadProject(app, user, projectId, 'read');
  const { db } = app.deps;
  const today = todayInSaoPaulo(app.deps.clock());
  const { input, rows } = await loadProjectCalc(db, projectId, today);
  const summary = summarizeProject(input);
  const { project } = rows;

  const [updatedAt, lastUpdateAt, snapshots, pendingRows, { feed }] = await Promise.all([
    lastChangeByItem(db, projectId),
    lastChangeOfProject(db, projectId),
    loadProjectSnapshots(db, projectId),
    db.select().from(clientPendings).where(eq(clientPendings.projectId, projectId)).orderBy(asc(clientPendings.dueDate)),
    listFeed(db, projectId, { limit: OVERVIEW_FEED_SIZE, storage: app.deps.storage }),
  ]);

  const civilIds = rows.items.filter((i) => i.kind === 'civil').map((i) => i.id);
  const civilOpenTasks = civilIds.length
    ? await db
        .select({ text: checklistTasks.text, itemId: checklistTasks.itemId })
        .from(checklistTasks)
        .where(and(inArray(checklistTasks.itemId, civilIds), eq(checklistTasks.done, false)))
        .orderBy(asc(checklistTasks.position))
    : [];
  civilOpenTasks.sort((a, b) => civilIds.indexOf(a.itemId) - civilIds.indexOf(b.itemId));

  const curve = curvePoints(input, summary, snapshots, project.contractDate);

  return {
    project: {
      id: project.id,
      code: project.code,
      name: project.name,
      city: project.city,
      state: project.state,
      status: project.status,
      statusLabel: PROJECT_STATUS_LABEL[project.status],
      contractDate: project.contractDate,
      contractDelivery: project.contractDelivery,
      showDemoModel: project.showDemoModel,
      lastUpdateAt: lastUpdateAt ? lastUpdateAt.toISOString() : null,
    },
    summary,
    zones: rows.zones.map((z) => {
      const s = summary.zones.find((x) => x.id === z.id)!;
      return { id: z.id, code: z.code, name: z.name, position: z.position, percent: s.percent, plannedPercent: s.plannedPercent, itemCount: s.itemCount };
    }),
    items: summary.items.map((s) => itemRow(rows, s.id, s, updatedAt.get(s.id))),
    milestones: [...rows.milestones]
      .sort((a, b) => a.position - b.position)
      .map((m) => ({
        id: m.id,
        name: m.name,
        plannedDate: m.plannedDate,
        forecastDate: m.forecastDate,
        actualDate: m.actualDate,
        note: m.note,
        position: m.position,
        status: milestoneStatus(m, today),
      })),
    pendings: pendingRows.map((p) => ({
      id: p.id,
      title: p.title,
      owner: p.owner,
      dueDate: p.dueDate,
      status: p.status,
      note: p.note,
      ...pendingFlags(p, today),
    })),
    kpis: computeKpis({
      items: input.items,
      summary,
      contractDelivery: project.contractDelivery,
      actualSeries: curve.filter((p) => p.date <= today).map((p) => p.actual),
      civilOpenTasks: civilOpenTasks.map((t) => t.text),
      pendings: pendingRows,
      today,
    }),
    stageFunnel: stageFunnel(input.items, summary),
    fieldSchedule: fieldSchedule(input.items, rows.zones.map((z) => z.id), today),
    feed,
  };
}

/** Detalhe do item: linha calculada, tarefas, notas (o cliente só vê as de cliente). */
export async function buildItemDetail(app: FastifyInstance, user: SessionUser, itemId: string): Promise<ItemDetailResponse> {
  const { db } = app.deps;
  const projectId = await projectIdOf(db, 'item', itemId);
  if (!projectId) throw httpError(404, 'not_found', 'Não encontrado.');
  await loadProject(app, user, projectId, 'read');
  const { input, rows } = await loadProjectCalc(db, projectId, todayInSaoPaulo(app.deps.clock()));
  const summary = summarizeProject(input).items.find((s) => s.id === itemId)!;

  const [[last], tasks, notes, itemPhotos] = await Promise.all([
    db.select({ at: max(changeEvents.at) }).from(changeEvents).where(eq(changeEvents.itemId, itemId)),
    db
      .select({ t: checklistTasks, doneByName: users.name })
      .from(checklistTasks)
      .leftJoin(users, eq(users.id, checklistTasks.doneBy))
      .where(eq(checklistTasks.itemId, itemId))
      .orderBy(asc(checklistTasks.position)),
    db
      .select({ n: itemNotes, authorName: users.name })
      .from(itemNotes)
      .innerJoin(users, eq(users.id, itemNotes.authorId))
      .where(
        user.role === 'client'
          ? and(eq(itemNotes.itemId, itemId), eq(itemNotes.visibility, 'client'))
          : eq(itemNotes.itemId, itemId),
      )
      .orderBy(desc(itemNotes.createdAt)),
    latestItemPhotos(db, app.deps.storage, itemId),
  ]);

  return {
    item: itemRow(rows, itemId, summary, last?.at ? new Date(last.at) : undefined),
    tasks: {
      todo: tasks.filter(({ t }) => !t.done).map(({ t }) => ({ id: t.id, text: t.text })),
      done: tasks
        .filter(({ t }) => t.done)
        .map(({ t, doneByName }) => ({
          id: t.id,
          text: t.text,
          doneAt: t.doneAt ? t.doneAt.toISOString() : null,
          doneBy: doneByName === null ? null : { name: doneByName },
        })),
    },
    notes: notes.map(({ n, authorName }) => ({
      id: n.id,
      text: n.text,
      visibility: n.visibility,
      author: { name: authorName },
      createdAt: n.createdAt.toISOString(),
    })),
    photos: itemPhotos,
  };
}
