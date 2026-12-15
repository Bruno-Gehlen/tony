import { z } from 'zod';
import { Role } from './auth.js';
import { isYearInRange } from '../dates.js';

const UUID = z.string().uuid('Identificador inválido.');
const isRealDate = (s: string): boolean => {
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD.')
  .refine(isRealDate, 'Data inexistente.')
  .refine((s) => isYearInRange(Number(s.slice(0, 4))), 'Use uma data entre 2000 e 2100.');
export const ProjectStatusSchema = z.enum(['design', 'manufacturing', 'assembly', 'testing', 'delivered']);

export const OrgCreate = z.object({
  name: z.string().trim().min(1, 'Informe o nome.'),
  kind: z.enum(['factory', 'client']),
  cnpj: z.string().trim().nullish(),
});
export type OrgCreate = z.infer<typeof OrgCreate>;

export const OrgUpdate = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').optional(),
  cnpj: z.string().trim().nullable().optional(),
});
export type OrgUpdate = z.infer<typeof OrgUpdate>;

export const OrgOut = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['factory', 'client']),
  cnpj: z.string().nullable(),
});
export type OrgOut = z.infer<typeof OrgOut>;

export const UserCreate = z.object({
  orgId: UUID,
  name: z.string().trim().min(1, 'Informe o nome.'),
  email: z.string().trim().email('E-mail inválido.'),
  role: Role,
  jobTitle: z.string().trim().nullish(),
});
export type UserCreate = z.infer<typeof UserCreate>;

export const UserUpdate = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').optional(),
  jobTitle: z.string().trim().nullable().optional(),
  active: z.boolean().optional(),
});
export type UserUpdate = z.infer<typeof UserUpdate>;

export const UserOut = z.object({
  id: z.string(),
  orgId: z.string(),
  name: z.string(),
  email: z.string(),
  role: Role,
  jobTitle: z.string().nullable(),
  active: z.boolean(),
  hasPassword: z.boolean(),
});
export type UserOut = z.infer<typeof UserOut>;

export const ProjectCreate = z.object({
  code: z.string().regex(/^[A-Za-z0-9-]{3,10}$/, 'Use de 3 a 10 caracteres: letras, números ou hífen.'),
  name: z.string().trim().min(1, 'Informe o nome.'),
  city: z.string().trim().min(1, 'Informe a cidade.'),
  state: z.string().length(2, 'Use a sigla com 2 letras.'),
  contractDate: IsoDateSchema,
  contractDelivery: IsoDateSchema,
  status: ProjectStatusSchema.optional(),
});
export type ProjectCreate = z.infer<typeof ProjectCreate>;

const SignerField = z.string().trim().max(120, 'Use no máximo 120 caracteres.').optional();
export const ProjectUpdate = ProjectCreate.partial().extend({
  showDemoModel: z.boolean().optional(),
  signerName: SignerField,
  signerRole: SignerField,
  signerRegistry: SignerField,
});
export type ProjectUpdate = z.infer<typeof ProjectUpdate>;

export const ProjectOut = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  city: z.string(),
  state: z.string(),
  contractDate: z.string(),
  contractDelivery: z.string(),
  status: ProjectStatusSchema,
  showDemoModel: z.boolean(),
  signerName: z.string().nullable(),
  signerRole: z.string().nullable(),
  signerRegistry: z.string().nullable(),
});
export type ProjectOut = z.infer<typeof ProjectOut>;

export const ProjectListItem = ProjectOut.pick({ id: true, code: true, name: true, city: true, state: true, status: true });
export const ProjectListResponse = z.object({ projects: z.array(ProjectListItem) });
export type ProjectListResponse = z.infer<typeof ProjectListResponse>;

export const ZoneOut = z.object({ id: z.string(), code: z.string(), name: z.string(), position: z.number() });
export type ZoneOut = z.infer<typeof ZoneOut>;
export const ProjectDetailResponse = z.object({
  project: ProjectOut,
  zones: z.array(ZoneOut),
  leaders: z.array(z.object({ id: z.string(), name: z.string(), email: z.string() })),
  accessOrgs: z.array(z.object({ id: z.string(), name: z.string() })),
});

export type ProjectDetailResponse = z.infer<typeof ProjectDetailResponse>;

export const ProjectLeadersBody = z.object({ userIds: z.array(UUID) });
export const ProjectAccessBody = z.object({ orgIds: z.array(UUID) });
