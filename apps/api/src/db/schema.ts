import type { ProjectStatus, TemplateStage } from '@tony/shared';
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  char,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const tstz = (name: string) => timestamp(name, { withTimezone: true });

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

const bigintArray = customType<{ data: number[]; driverData: string[] | string }>({
  dataType: () => 'bigint[]',
  toDriver: (v) => `{${v.join(',')}}`,
  fromDriver: (v) =>
    typeof v === 'string'
      ? v.replace(/[{}]/g, '').split(',').filter(Boolean).map(Number)
      : v.map(Number),
});

export const organizations = pgTable('organizations', {
  id: id(),
  name: text('name').notNull(),
  kind: text('kind', { enum: ['factory', 'client'] }).notNull(),
  cnpj: text('cnpj'),
  createdAt: createdAt(),
});

export const users = pgTable(
  'users',
  {
    id: id(),
    orgId: uuid('org_id').notNull().references(() => organizations.id),
    name: text('name').notNull(),
    email: text('email').notNull(),
    passwordHash: text('password_hash'),
    role: text('role', { enum: ['admin', 'leader', 'client'] }).notNull(),
    jobTitle: text('job_title'),
    active: boolean('active').notNull().default(true),
    dailyDigest: boolean('daily_digest').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('users_email_lower_idx').on(sql`lower(${t.email})`)],
);

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: tstz('expires_at').notNull(),
  createdAt: createdAt(),
});

export const authTokens = pgTable('auth_tokens', {
  id: text('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  purpose: text('purpose', { enum: ['invite', 'reset'] }).notNull(),
  expiresAt: tstz('expires_at').notNull(),
  usedAt: tstz('used_at'),
  createdAt: createdAt(),
});

export const projects = pgTable('projects', {
  id: id(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  city: text('city').notNull(),
  state: char('state', { length: 2 }).notNull(),
  contractDate: date('contract_date', { mode: 'string' }).notNull(),
  contractDelivery: date('contract_delivery', { mode: 'string' }).notNull(),
  status: text('status').$type<ProjectStatus>().notNull().default('design'),
  showDemoModel: boolean('show_demo_model').notNull().default(true),
  signerName: text('signer_name'),
  signerRole: text('signer_role'),
  signerRegistry: text('signer_registry'),
  createdAt: createdAt(),
});

export const projectAccess = pgTable(
  'project_access',
  {
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.orgId] })],
);

export const projectLeaders = pgTable(
  'project_leaders',
  {
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.userId] })],
);

export const stageTemplates = pgTable('stage_templates', {
  id: id(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  stages: jsonb('stages').$type<TemplateStage[]>().notNull(),
  createdAt: createdAt(),
});

export const zones = pgTable(
  'zones',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    position: integer('position').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('zones_project_code_idx').on(t.projectId, t.code)],
);

export const items = pgTable(
  'items',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    zoneId: uuid('zone_id').notNull().references(() => zones.id),
    tag: text('tag').notNull(),
    name: text('name').notNull(),
    kind: text('kind').notNull(),
    weight: doublePrecision('weight').notNull().default(1),
    position: integer('position').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('items_project_tag_idx').on(t.projectId, t.tag), index('items_zone_idx').on(t.zoneId)],
);

export const itemStages = pgTable(
  'item_stages',
  {
    id: id(),
    itemId: uuid('item_id').notNull().references(() => items.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    name: text('name').notNull(),
    weight: integer('weight').notNull(),
    percent: integer('percent').notNull().default(0),
    plannedStart: date('planned_start', { mode: 'string' }),
    plannedEnd: date('planned_end', { mode: 'string' }),
    forecastEnd: date('forecast_end', { mode: 'string' }),
    actualStart: date('actual_start', { mode: 'string' }),
    actualEnd: date('actual_end', { mode: 'string' }),
    visual: text('visual').notNull(),
    isField: boolean('is_field').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('item_stages_percent_range', sql`${t.percent} between 0 and 100`),
    index('item_stages_item_idx').on(t.itemId),
  ],
);

export const checklistTasks = pgTable(
  'checklist_tasks',
  {
    id: id(),
    itemId: uuid('item_id').notNull().references(() => items.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    done: boolean('done').notNull().default(false),
    doneAt: tstz('done_at'),
    doneBy: uuid('done_by').references(() => users.id),
    position: integer('position').notNull(),
    createdBy: uuid('created_by').notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index('checklist_tasks_item_idx').on(t.itemId)],
);

export const itemNotes = pgTable(
  'item_notes',
  {
    id: id(),
    itemId: uuid('item_id').notNull().references(() => items.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    visibility: text('visibility', { enum: ['client', 'internal'] }).notNull(),
    authorId: uuid('author_id').notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index('item_notes_item_idx').on(t.itemId)],
);

export const photos = pgTable(
  'photos',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id').references(() => items.id, { onDelete: 'set null' }),
    status: text('status', { enum: ['pending', 'ready'] }).notNull(),
    originalKey: text('original_key').notNull(),
    thumbKey: text('thumb_key'),
    mediumKey: text('medium_key'),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    caption: text('caption'),
    origin: text('origin', { enum: ['factory', 'site'] }),
    takenAt: tstz('taken_at'),
    uploadedBy: uuid('uploaded_by').notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index('photos_project_idx').on(t.projectId)],
);

export const documents = pgTable(
  'documents',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['pending', 'ready'] }).notNull(),
    name: text('name').notNull(),
    category: text('category', {
      enum: ['contrato', 'art', 'licenca', 'manual', 'relatorio', 'outro'],
    }).notNull(),
    storageKey: text('storage_key').notNull(),
    contentType: text('content_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    uploadedBy: uuid('uploaded_by').notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index('documents_project_idx').on(t.projectId)],
);

export const milestones = pgTable('milestones', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  plannedDate: date('planned_date', { mode: 'string' }).notNull(),
  forecastDate: date('forecast_date', { mode: 'string' }),
  actualDate: date('actual_date', { mode: 'string' }),
  note: text('note').notNull().default(''),
  position: integer('position').notNull(),
  createdAt: createdAt(),
});

export const clientPendings = pgTable('client_pendings', {
  id: id(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  owner: text('owner').notNull(),
  dueDate: date('due_date', { mode: 'string' }).notNull(),
  status: text('status', { enum: ['open', 'done'] }).notNull(),
  note: text('note').notNull().default(''),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  createdAt: createdAt(),
});

/** Registro só de inserção: o código nunca atualiza nem apaga linhas desta tabela. */
export const changeEvents = pgTable(
  'change_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id').references(() => items.id, { onDelete: 'set null' }),
    entity: text('entity', { enum: ['stage', 'task', 'note', 'photo'] }).notNull(),
    entityId: uuid('entity_id').notNull(),
    field: text('field').notNull(),
    before: jsonb('before'),
    after: jsonb('after'),
    meta: jsonb('meta').notNull().default({}),
    userId: uuid('user_id').notNull().references(() => users.id),
    at: tstz('at').notNull(),
    revertsEventId: bigint('reverts_event_id', { mode: 'number' }),
    createdAt: createdAt(),
  },
  (t) => [index('change_events_project_idx').on(t.projectId, t.at), index('change_events_item_idx').on(t.itemId)],
);

export const feedEntries = pgTable(
  'feed_entries',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    /** Nulo: atualização do projeto como um todo (ex.: foto sem peça). */
    itemId: uuid('item_id').references(() => items.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id),
    startedAt: tstz('started_at').notNull(),
    endedAt: tstz('ended_at').notNull(),
    summary: text('summary').notNull(),
    clientNote: text('client_note'),
    eventIds: bigintArray('event_ids').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('feed_entries_project_idx').on(t.projectId, t.endedAt)],
);

export const progressSnapshots = pgTable(
  'progress_snapshots',
  {
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    date: date('date', { mode: 'string' }).notNull(),
    scope: text('scope', { enum: ['project', 'zone', 'item'] }).notNull(),
    scopeId: uuid('scope_id').notNull(),
    actual: doublePrecision('actual'),
    planned: doublePrecision('planned'),
    source: text('source', { enum: ['auto', 'manual'] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.date, t.scope, t.scopeId] })],
);

/** Fotos, miniaturas e documentos, quando o armazenamento é o próprio Postgres (`STORAGE=postgres`). */
export const storedFiles = pgTable('stored_files', {
  key: text('key').primaryKey(),
  contentType: text('content_type').notNull(),
  size: integer('size').notNull(),
  body: bytea('body').notNull(),
  createdAt: createdAt(),
});
