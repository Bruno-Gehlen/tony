import {
  addDays,
  summarizeProject,
  todayInSaoPaulo,
  type CurvePoint,
  type IsoDate,
  type SessionUser,
  type Situation,
} from '@tony/shared';
import { and, asc, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { loadProject } from '../access/guard.js';
import { clientPendings, feedEntries, items, organizations, photos, projectAccess } from '../db/schema.js';
import { curvePoints, loadProjectSnapshots } from '../services/curve.js';
import { fieldSchedule } from '../services/kpis.js';
import { loadProjectCalc } from '../services/project-data.js';
import { firstSnapshotDate, snapshotsAt } from '../services/snapshots.js';
import { parsePeriod, reportMonths, type ReportPeriod } from './period.js';

export const REPORT_MAX_PHOTOS = 12;
/** Fotos candidatas lidas do banco: sobra para pular miniaturas que sumiram do armazenamento. */
const PHOTO_CANDIDATES = REPORT_MAX_PHOTOS * 4;

/** % no fim do período, planejado no fim e avanço no período (pontos); null = "—". */
export interface PeriodPct {
  end: number | null;
  planned: number | null;
  advance: number | null;
}

export interface ReportData {
  project: { id: string; code: string; name: string; city: string; state: string; contractDelivery: IsoDate; clientNames: string[] };
  factoryName: string | null;
  signer: { name: string | null; role: string | null; registry: string | null };
  period: ReportPeriod;
  issuedAt: Date;
  overall: PeriodPct & { forecastDelivery: IsoDate | null; deliveryDeviationDays: number | null };
  /** pontos com date <= period.end */
  curve: CurvePoint[];
  zones: (PeriodPct & { id: string; code: string; name: string; situationToday: Situation | null })[];
  items: (PeriodPct & { id: string; zoneId: string; tag: string; name: string; stageToday: string | null; situationToday: Situation | null })[];
  milestones: { name: string; plannedDate: IsoDate; actualDate: IsoDate | null; forecastDate: IsoDate | null; state: 'done' | 'late' | 'planned' }[];
  pendings: { title: string; owner: string; dueDate: IsoDate; note: string; state: 'open' | 'resolved_in_period' }[];
  /** ordem de data crescente; `endedAt` em ISO (UTC) */
  feed: { endedAt: string; zoneId: string; itemTag: string; itemName: string; summary: string; clientNote: string | null }[];
  /** até 12, mais recentes primeiro; `date` = taken_at (ou created_at) em ISO (UTC) */
  photos: { dataUri: string; date: string; itemName: string | null; caption: string | null }[];
}

type Pct = { actual: number | null; planned: number | null };

/** Dia (Brasília) de um instante. */
const dayOf = (d: Date): IsoDate => todayInSaoPaulo(d);

/** Expressão SQL: dia em Brasília de uma coluna timestamptz, dentro do período (início opcional). */
function inPeriod(column: SQL, start: IsoDate | null, end: IsoDate): SQL {
  const day = sql`(${column} at time zone 'America/Sao_Paulo')::date`;
  return start === null ? sql`${day} <= ${end}::date` : sql`${day} between ${start}::date and ${end}::date`;
}

/** Dados do relatório do projeto no período pedido; mesmos números do modo Dados. Sem leitura: 404. */
export async function buildReportData(
  app: FastifyInstance,
  user: SessionUser,
  projectId: string,
  rawPeriod: string,
): Promise<ReportData> {
  const project = await loadProject(app, user, projectId, 'read');
  const { db, storage } = app.deps;
  const issuedAt = app.deps.clock();
  const today = todayInSaoPaulo(issuedAt);
  const months = reportMonths(project.contractDate, await firstSnapshotDate(db, projectId), today);
  const period = parsePeriod(rawPeriod, today, months.at(-1)!);
  const { start, end } = period;

  const { input, rows } = await loadProjectCalc(db, projectId, today);
  const summary = summarizeProject(input);
  // Planejado no fim do período: a mesma conta da curva (plano atual na data do fim), nunca o do snapshot.
  const plannedSummary = period.closed ? summarizeProject({ ...input, today: end }) : summary;

  // Realizado no fim: snapshot do último dia se o mês fechou; senão o cálculo ao vivo de hoje.
  const endSnaps = period.closed ? await snapshotsAt(db, projectId, end) : null;
  // Começo: snapshot da véspera do período (mês) ou zero ("desde o início").
  const startSnaps = start === null ? null : await snapshotsAt(db, projectId, addDays(start, -1));

  const endOf = (scopeId: string, live: Pct): Pct =>
    endSnaps ? { actual: endSnaps.get(scopeId)?.actual ?? null, planned: live.planned } : live;
  /** Sem snapshot na véspera: zero se o escopo nasceu no período; senão desconhecido. */
  const startOf = (scopeId: string, createdAt: Date): number | null => {
    if (start === null) return 0;
    const s = startSnaps!.get(scopeId);
    if (s) return s.actual;
    return dayOf(createdAt) >= start ? 0 : null;
  };
  const pct = (scopeId: string, createdAt: Date, live: Pct): PeriodPct => {
    const e = endOf(scopeId, live);
    const s = startOf(scopeId, createdAt);
    return { end: e.actual, planned: e.planned, advance: e.actual !== null && s !== null ? e.actual - s : null };
  };

  const schedule = fieldSchedule(input.items, rows.zones.map((z) => z.id), today);
  // Com ponto no fim do período: o eixo termina nele e o planejado do resumo bate com a curva.
  const curve = curvePoints(input, summary, await loadProjectSnapshots(db, projectId), project.contractDate, [end]).filter(
    (p) => p.date <= end,
  );
  /** Mês fechado: zonas e itens criados depois do fim (dia de Brasília) ainda não existiam. */
  const existedAtEnd = (createdAt: Date): boolean => !period.closed || dayOf(createdAt) <= end;

  const zonesOut = rows.zones.filter((z) => existedAtEnd(z.createdAt)).map((z) => {
    const s = summary.zones.find((x) => x.id === z.id)!;
    const ps = plannedSummary.zones.find((x) => x.id === z.id)!;
    return {
      id: z.id,
      code: z.code,
      name: z.name,
      ...pct(z.id, z.createdAt, { actual: s.percent, planned: ps.plannedPercent }),
      situationToday: schedule.find((f) => f.zoneId === z.id)?.situation ?? null,
    };
  });

  const itemsOut = summary.items.flatMap((s) => {
    const it = rows.items.find((i) => i.id === s.id)!;
    if (!existedAtEnd(it.createdAt)) return [];
    const stages = rows.stages.filter((st) => st.itemId === s.id);
    const ps = plannedSummary.items.find((x) => x.id === s.id)!;
    return {
      id: it.id,
      zoneId: it.zoneId,
      tag: it.tag,
      name: it.name,
      ...pct(it.id, it.createdAt, { actual: s.percent, planned: ps.plannedPercent }),
      stageToday: s.currentStage === null ? null : (stages[s.currentStage]?.name ?? null),
      situationToday: s.situation,
    };
  });

  const milestonesOut = [...rows.milestones]
    .sort((a, b) => a.position - b.position)
    .map((m) => ({
      name: m.name,
      plannedDate: m.plannedDate,
      actualDate: m.actualDate,
      forecastDate: m.forecastDate,
      state: (m.actualDate !== null && m.actualDate <= end
        ? 'done'
        : (m.forecastDate ?? m.plannedDate) < end
          ? 'late'
          : 'planned') as 'done' | 'late' | 'planned',
    }));

  const [pendingRows, feedRows, photoRows, [factory], clients] = await Promise.all([
    db.select().from(clientPendings).where(eq(clientPendings.projectId, projectId)).orderBy(asc(clientPendings.dueDate), asc(clientPendings.createdAt)),
    // Mesma fonte do feed do modo Dados (`listFeed`): só `feed_entries`, nunca `item_notes` internas.
    db
      .select({ f: feedEntries, itemName: items.name, itemTag: items.tag, zoneId: items.zoneId })
      .from(feedEntries)
      .innerJoin(items, eq(items.id, feedEntries.itemId))
      .where(and(eq(feedEntries.projectId, projectId), inPeriod(sql`${feedEntries.endedAt}`, start, end)))
      .orderBy(asc(feedEntries.endedAt), asc(feedEntries.id)),
    // Mesmas regras de `listPhotos`: prontas; aqui também só as que têm miniatura.
    db
      .select({ p: photos, itemName: items.name })
      .from(photos)
      .leftJoin(items, eq(items.id, photos.itemId))
      .where(
        and(
          eq(photos.projectId, projectId),
          eq(photos.status, 'ready'),
          sql`${photos.thumbKey} is not null`,
          inPeriod(sql`coalesce(${photos.takenAt}, ${photos.createdAt})`, start, end),
        ),
      )
      .orderBy(sql`coalesce(${photos.takenAt}, ${photos.createdAt}) desc`, desc(photos.id))
      .limit(PHOTO_CANDIDATES),
    db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.kind, 'factory'))
      .orderBy(asc(organizations.createdAt), asc(organizations.id))
      .limit(1),
    db
      .select({ name: organizations.name })
      .from(projectAccess)
      .innerJoin(organizations, eq(organizations.id, projectAccess.orgId))
      .where(eq(projectAccess.projectId, projectId))
      .orderBy(asc(organizations.name)),
  ]);

  const pendingsOut: ReportData['pendings'] = [];
  for (const p of pendingRows) {
    if (dayOf(p.createdAt) > end) continue;
    const resolved = p.resolvedAt ? dayOf(p.resolvedAt) : null;
    let state: 'open' | 'resolved_in_period' | null = null;
    if (p.status === 'open' || (resolved !== null && resolved > end)) state = 'open';
    else if (resolved !== null && (start === null || resolved >= start)) state = 'resolved_in_period';
    // concluída sem `resolved_at` (anterior à coluna) ou resolvida antes do período: fora
    if (state) pendingsOut.push({ title: p.title, owner: p.owner, dueDate: p.dueDate, note: p.note, state });
  }

  const photosOut: ReportData['photos'] = [];
  for (const { p, itemName } of photoRows) {
    if (photosOut.length >= REPORT_MAX_PHOTOS) break;
    let thumb: Buffer;
    try {
      thumb = await storage.get(p.thumbKey!);
    } catch (err) {
      app.log.warn({ err, photoId: p.id }, 'relatório: miniatura da foto não encontrada; foto pulada');
      continue;
    }
    photosOut.push({
      dataUri: `data:image/webp;base64,${thumb.toString('base64')}`,
      date: (p.takenAt ?? p.createdAt).toISOString(),
      itemName,
      caption: p.caption,
    });
  }

  return {
    project: {
      id: project.id,
      code: project.code,
      name: project.name,
      city: project.city,
      state: project.state,
      contractDelivery: project.contractDelivery,
      clientNames: clients.map((c) => c.name),
    },
    factoryName: factory?.name ?? null,
    signer: { name: project.signerName, role: project.signerRole, registry: project.signerRegistry },
    period,
    issuedAt,
    overall: {
      ...pct(projectId, project.createdAt, { actual: summary.percent, planned: plannedSummary.plannedPercent }),
      forecastDelivery: summary.forecastDelivery,
      deliveryDeviationDays: summary.deliveryDeviationDays,
    },
    curve,
    zones: zonesOut,
    items: itemsOut,
    milestones: milestonesOut,
    pendings: pendingsOut,
    feed: feedRows.map(({ f, itemName, itemTag, zoneId }) => ({
      endedAt: f.endedAt.toISOString(),
      zoneId,
      itemTag,
      itemName,
      summary: f.summary,
      clientNote: f.clientNote,
    })),
    photos: photosOut,
  };
}
