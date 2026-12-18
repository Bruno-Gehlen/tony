import { z } from 'zod';
import { ProjectStatusSchema } from './admin.js';

const IsoDateOut = z.string();
const Pct = z.number().nullable();
const SituationSchema = z.enum(['on_track', 'attention', 'late']);
const ItemVisualSchema = z.enum(['outline', 'translucent', 'assembling', 'assembled', 'tested']);
const StageVisualSchema = z.enum(['outline', 'translucent', 'assembling', 'assembled']);

export const OverviewStage = z.object({
  id: z.string(),
  name: z.string(),
  position: z.number(),
  weight: z.number(),
  percent: z.number(),
  plannedStart: IsoDateOut.nullable(),
  plannedEnd: IsoDateOut.nullable(),
  forecastEnd: IsoDateOut.nullable(),
  actualStart: IsoDateOut.nullable(),
  actualEnd: IsoDateOut.nullable(),
  isField: z.boolean(),
  visual: StageVisualSchema,
});
export type OverviewStage = z.infer<typeof OverviewStage>;

export const OverviewItem = z.object({
  id: z.string(),
  zoneId: z.string(),
  tag: z.string(),
  name: z.string(),
  kind: z.enum(['equipment', 'civil']),
  weight: z.number(),
  position: z.number(),
  /** `at` mais recente dos eventos do item (ISO), ou null. */
  updatedAt: z.string().nullable(),
  currentStageName: z.string().nullable(),
  percent: Pct,
  plannedPercent: Pct,
  currentStage: z.number().nullable(),
  visual: ItemVisualSchema,
  forecastEnd: IsoDateOut.nullable(),
  deviationDays: z.number().nullable(),
  situation: SituationSchema.nullable(),
  stages: z.array(OverviewStage),
});
export type OverviewItem = z.infer<typeof OverviewItem>;

export const FeedItem = z.object({
  id: z.string(),
  /** Nulos numa atualização do projeto como um todo (ex.: foto sem peça). */
  itemId: z.string().nullable(),
  itemName: z.string().nullable(),
  itemTag: z.string().nullable(),
  user: z.object({ name: z.string() }),
  startedAt: z.string(),
  endedAt: z.string(),
  summary: z.string(),
  clientNote: z.string().nullable(),
  photos: z.array(z.object({ id: z.string(), thumbUrl: z.string() })),
});
export type FeedItem = z.infer<typeof FeedItem>;

const ItemSummarySchema = z.object({
  id: z.string(),
  percent: Pct,
  plannedPercent: Pct,
  currentStage: z.number().nullable(),
  visual: ItemVisualSchema,
  forecastEnd: IsoDateOut.nullable(),
  deviationDays: z.number().nullable(),
  situation: SituationSchema.nullable(),
});

export const ProjectSummarySchema = z.object({
  percent: Pct,
  plannedPercent: Pct,
  items: z.array(ItemSummarySchema),
  zones: z.array(z.object({ id: z.string(), percent: Pct, plannedPercent: Pct, itemCount: z.number() })),
  forecastDelivery: IsoDateOut.nullable(),
  deliveryDeviationDays: z.number().nullable(),
  daysLeft: z.number().nullable(),
});

export const OverviewResponse = z.object({
  project: z.object({
    id: z.string(),
    code: z.string(),
    name: z.string(),
    city: z.string(),
    state: z.string(),
    status: ProjectStatusSchema,
    statusLabel: z.string(),
    contractDate: IsoDateOut,
    contractDelivery: IsoDateOut,
    showDemoModel: z.boolean(),
    lastUpdateAt: z.string().nullable(),
  }),
  summary: ProjectSummarySchema,
  zones: z.array(
    z.object({
      id: z.string(),
      code: z.string(),
      name: z.string(),
      position: z.number(),
      percent: Pct,
      plannedPercent: Pct,
      itemCount: z.number(),
    }),
  ),
  items: z.array(OverviewItem),
  milestones: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      plannedDate: IsoDateOut,
      forecastDate: IsoDateOut.nullable(),
      actualDate: IsoDateOut.nullable(),
      note: z.string(),
      position: z.number(),
      status: z.enum(['done', 'on_track', 'at_risk']),
    }),
  ),
  pendings: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      owner: z.string(),
      dueDate: IsoDateOut,
      status: z.enum(['open', 'done']),
      note: z.string(),
      dueSoon: z.boolean(),
      overdue: z.boolean(),
    }),
  ),
  kpis: z.object({
    progress: z.object({ percent: Pct, plannedPercent: Pct, deltaPp: z.number().nullable(), spark: z.array(z.number()) }),
    delivery: z.object({
      forecast: IsoDateOut.nullable(),
      contract: IsoDateOut,
      deviationDays: z.number().nullable(),
      daysLeft: z.number().nullable(),
    }),
    equipment: z.object({ assembled: z.number(), total: z.number(), assembling: z.number(), inTransit: z.number() }),
    civil: z.object({ percent: Pct, remaining: z.array(z.string()) }),
    pendings: z.object({ open: z.number(), dueIn7Days: z.number() }),
  }),
  stageFunnel: z.array(z.object({ label: z.string(), count: z.number(), itemIds: z.array(z.string()) })),
  fieldSchedule: z.array(
    z.object({
      zoneId: z.string(),
      plannedStart: IsoDateOut.nullable(),
      plannedEnd: IsoDateOut.nullable(),
      actualStart: IsoDateOut.nullable(),
      forecastEnd: IsoDateOut.nullable(),
      deviationDays: z.number().nullable(),
      situation: SituationSchema.nullable(),
    }),
  ),
  /** As 10 entradas mais recentes. */
  feed: z.array(FeedItem),
});
export type OverviewResponse = z.infer<typeof OverviewResponse>;

export const FeedQuery = z.object({
  before: z.iso.datetime({ offset: true, error: 'Use uma data e hora ISO 8601.' }).optional(),
  limit: z.coerce.number().int().min(1, 'Use de 1 a 50.').max(50, 'Use de 1 a 50.').default(20),
});
export type FeedQuery = z.infer<typeof FeedQuery>;

export const FeedResponse = z.object({ feed: z.array(FeedItem), nextBefore: z.string().nullable() });
export type FeedResponse = z.infer<typeof FeedResponse>;

export const CurvePoint = z.object({ date: IsoDateOut, planned: Pct, actual: Pct });
export type CurvePoint = z.infer<typeof CurvePoint>;

export const CurveResponse = z.object({
  points: z.array(CurvePoint),
  today: IsoDateOut,
  contractDelivery: IsoDateOut.nullable(),
});
export type CurveResponse = z.infer<typeof CurveResponse>;

export const ItemDetailResponse = z.object({
  item: OverviewItem,
  tasks: z.object({
    todo: z.array(z.object({ id: z.string(), text: z.string() })),
    done: z.array(
      z.object({
        id: z.string(),
        text: z.string(),
        doneAt: z.string().nullable(),
        doneBy: z.object({ name: z.string() }).nullable(),
      }),
    ),
  }),
  notes: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      visibility: z.enum(['client', 'internal']),
      author: z.object({ name: z.string() }),
      createdAt: z.string(),
    }),
  ),
  photos: z.array(z.object({ id: z.string(), thumbUrl: z.string() })),
});
export type ItemDetailResponse = z.infer<typeof ItemDetailResponse>;
