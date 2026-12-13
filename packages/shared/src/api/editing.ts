import { z } from 'zod';
import { IsoDateSchema } from './admin.js';

export const StagePatch = z.object({
  percent: z
    .number()
    .int('Use um número inteiro.')
    .min(0, 'O percentual vai de 0 a 100.')
    .max(100, 'O percentual vai de 0 a 100.')
    .optional(),
  forecastEnd: IsoDateSchema.nullable().optional(),
});
export type StagePatch = z.infer<typeof StagePatch>;

export const TaskCreate = z.object({ text: z.string().trim().min(1, 'Informe a tarefa.') });
export type TaskCreate = z.infer<typeof TaskCreate>;

export const TaskPatch = z.object({
  done: z.boolean().optional(),
  text: z.string().trim().min(1, 'Informe a tarefa.').optional(),
});
export type TaskPatch = z.infer<typeof TaskPatch>;

export const NoteCreate = z.object({
  text: z.string().trim().min(1, 'Escreva a nota.'),
  visibility: z.enum(['client', 'internal']),
});
export type NoteCreate = z.infer<typeof NoteCreate>;

export const ChangeEventOut = z.object({
  id: z.number(),
  field: z.string(),
  before: z.unknown(),
  after: z.unknown(),
});
export type ChangeEventOut = z.infer<typeof ChangeEventOut>;

export const StageOut = z.object({
  id: z.string(),
  itemId: z.string(),
  position: z.number(),
  name: z.string(),
  weight: z.number(),
  percent: z.number(),
  plannedStart: z.string().nullable(),
  plannedEnd: z.string().nullable(),
  forecastEnd: z.string().nullable(),
  actualStart: z.string().nullable(),
  actualEnd: z.string().nullable(),
});
export type StageOut = z.infer<typeof StageOut>;

export const ItemSummaryOut = z.object({
  id: z.string(),
  percent: z.number().nullable(),
  plannedPercent: z.number().nullable(),
  currentStage: z.number().nullable(),
  visual: z.enum(['outline', 'translucent', 'assembling', 'assembled', 'tested']),
  forecastEnd: z.string().nullable(),
  deviationDays: z.number().nullable(),
  situation: z.enum(['on_track', 'attention', 'late']).nullable(),
});

export const TaskOut = z.object({
  id: z.string(),
  itemId: z.string(),
  text: z.string(),
  done: z.boolean(),
  doneAt: z.string().nullable(),
  position: z.number(),
});
export type TaskOut = z.infer<typeof TaskOut>;

export const NoteOut = z.object({
  id: z.string(),
  itemId: z.string(),
  text: z.string(),
  visibility: z.enum(['client', 'internal']),
  authorId: z.string(),
  createdAt: z.string(),
});
export type NoteOut = z.infer<typeof NoteOut>;

export const StagePatchResponse = z.object({ stage: StageOut, item: ItemSummaryOut, events: z.array(ChangeEventOut) });
export const TaskResponse = z.object({ task: TaskOut, events: z.array(ChangeEventOut) });
export const EventsResponse = z.object({ events: z.array(ChangeEventOut) });
export const NoteResponse = z.object({ note: NoteOut, events: z.array(ChangeEventOut) });

export const HistoryRowOut = z.object({
  id: z.number(),
  at: z.string(),
  user: z.object({ id: z.string(), name: z.string() }),
  entity: z.enum(['stage', 'task', 'note', 'photo']),
  field: z.string(),
  label: z.string(),
  before: z.unknown(),
  after: z.unknown(),
  revertsEventId: z.number().nullable(),
});
export type HistoryRowOut = z.infer<typeof HistoryRowOut>;
export const HistoryResponse = z.object({ history: z.array(HistoryRowOut) });
