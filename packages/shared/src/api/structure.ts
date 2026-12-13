import { z } from 'zod';
import { IsoDateSchema } from './admin.js';

const UUID = z.string().uuid('Identificador inválido.');
const ItemKindSchema = z.enum(['equipment', 'civil']);
const VisualSchema = z.enum(['outline', 'translucent', 'assembling', 'assembled']);

export const StageTemplatesResponse = z.object({
  templates: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      stages: z.array(
        z.object({ name: z.string(), weight: z.number(), visual: VisualSchema, isField: z.boolean() }),
      ),
    }),
  ),
});
export type StageTemplatesResponse = z.infer<typeof StageTemplatesResponse>;

export const ZoneCreate = z.object({
  code: z.string().trim().min(1, 'Informe o código.'),
  name: z.string().trim().min(1, 'Informe o nome.'),
  position: z.number().int().min(0).optional(),
});
export type ZoneCreate = z.infer<typeof ZoneCreate>;

export const ZoneUpdate = ZoneCreate.partial();
export type ZoneUpdate = z.infer<typeof ZoneUpdate>;

export const ZoneRowOut = z.object({ id: z.string(), code: z.string(), name: z.string(), position: z.number() });
export type ZoneRowOut = z.infer<typeof ZoneRowOut>;

export const ItemCreate = z.object({
  zoneId: UUID,
  tag: z.string().trim().min(1, 'Informe a tag.'),
  name: z.string().trim().min(1, 'Informe o nome.'),
  kind: ItemKindSchema,
  weight: z.number().min(0, 'O peso não pode ser negativo.').default(1),
  position: z.number().int().min(0).optional(),
});
export type ItemCreate = z.infer<typeof ItemCreate>;

export const ItemUpdate = z.object({
  zoneId: UUID.optional(),
  tag: z.string().trim().min(1, 'Informe a tag.').optional(),
  name: z.string().trim().min(1, 'Informe o nome.').optional(),
  weight: z.number().min(0, 'O peso não pode ser negativo.').optional(),
  position: z.number().int().min(0).optional(),
});
export type ItemUpdate = z.infer<typeof ItemUpdate>;

export const ItemRowOut = z.object({
  id: z.string(),
  zoneId: z.string(),
  tag: z.string(),
  name: z.string(),
  kind: z.string(),
  weight: z.number(),
  position: z.number(),
});
export type ItemRowOut = z.infer<typeof ItemRowOut>;

export const PlanningStageOut = z.object({
  stageId: z.string(),
  name: z.string(),
  position: z.number(),
  weight: z.number(),
  plannedStart: z.string().nullable(),
  plannedEnd: z.string().nullable(),
});
export const PlanningItem = z.object({
  itemId: z.string(),
  tag: z.string(),
  name: z.string(),
  zoneCode: z.string(),
  weight: z.number(),
  stages: z.array(PlanningStageOut),
});
export type PlanningItem = z.infer<typeof PlanningItem>;

export const PlanningResponse = z.object({ contractDelivery: z.string(), items: z.array(PlanningItem) });
export type PlanningResponse = z.infer<typeof PlanningResponse>;

export const PlanningPut = z.object({
  contractDelivery: IsoDateSchema.optional(),
  items: z.array(
    z.object({
      itemId: z.string(),
      weight: z.number().min(0, 'O peso não pode ser negativo.').optional(),
      stages: z.array(
        z.object({
          stageId: z.string(),
          weight: z.number().int().min(0, 'O peso não pode ser negativo.'),
          plannedStart: IsoDateSchema.nullable(),
          plannedEnd: IsoDateSchema.nullable(),
        }),
      ),
    }),
  ),
});
export type PlanningPut = z.infer<typeof PlanningPut>;

/** Histórico manual anterior à plataforma: um % realizado por mês (AAAA-MM), em ordem de mês. */
export const BaselineResponse = z.object({ months: z.array(z.object({ month: z.string(), percent: z.number() })) });
export type BaselineResponse = z.infer<typeof BaselineResponse>;

// ---- marcos e pendências do cliente ----
export const MilestoneCreate = z.object({
  name: z.string().trim().min(1, 'Informe o nome.'),
  plannedDate: IsoDateSchema,
  note: z.string().trim().optional(),
  position: z.number().int().min(0).optional(),
});
export type MilestoneCreate = z.infer<typeof MilestoneCreate>;

export const MilestoneUpdate = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').optional(),
  plannedDate: IsoDateSchema.optional(),
  position: z.number().int().min(0).optional(),
  forecastDate: IsoDateSchema.nullable().optional(),
  actualDate: IsoDateSchema.nullable().optional(),
  note: z.string().trim().optional(),
});
export type MilestoneUpdate = z.infer<typeof MilestoneUpdate>;

export const MilestoneRowOut = z.object({
  id: z.string(),
  name: z.string(),
  plannedDate: z.string(),
  forecastDate: z.string().nullable(),
  actualDate: z.string().nullable(),
  note: z.string(),
  position: z.number(),
});
export type MilestoneRowOut = z.infer<typeof MilestoneRowOut>;

export const PendingCreate = z.object({
  title: z.string().trim().min(1, 'Informe o título.'),
  owner: z.string().trim().min(1, 'Informe o responsável.'),
  dueDate: IsoDateSchema,
  note: z.string().trim().optional(),
});
export type PendingCreate = z.infer<typeof PendingCreate>;

export const PendingUpdate = z.object({
  title: z.string().trim().min(1, 'Informe o título.').optional(),
  owner: z.string().trim().min(1, 'Informe o responsável.').optional(),
  dueDate: IsoDateSchema.optional(),
  status: z.enum(['open', 'done']).optional(),
  note: z.string().trim().optional(),
});
export type PendingUpdate = z.infer<typeof PendingUpdate>;

export const PendingRowOut = z.object({
  id: z.string(),
  title: z.string(),
  owner: z.string(),
  dueDate: z.string(),
  status: z.enum(['open', 'done']),
  note: z.string(),
});
export type PendingRowOut = z.infer<typeof PendingRowOut>;
