import { z } from 'zod';

export const Role = z.enum(['admin', 'leader', 'client']);
export type Role = z.infer<typeof Role>;

export const SessionUser = z.object({
  id: z.string(),
  orgId: z.string(),
  name: z.string(),
  email: z.string(),
  role: Role,
});
export type SessionUser = z.infer<typeof SessionUser>;

export const LoginBody = z.object({
  email: z.string().min(1, 'Informe o e-mail.'),
  password: z.string().min(1, 'Informe a senha.'),
});
export type LoginBody = z.infer<typeof LoginBody>;

export const MeResponse = z.object({ user: SessionUser });
export type MeResponse = z.infer<typeof MeResponse>;
