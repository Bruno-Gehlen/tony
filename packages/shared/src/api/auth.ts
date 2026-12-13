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

/** Limites que também protegem as chaves do limitador de tentativas em memória. */
const Email = z.string().min(1, 'Informe o e-mail.').max(254, 'E-mail inválido.');

export const LoginBody = z.object({
  email: Email,
  password: z.string().min(1, 'Informe a senha.').max(256, 'Senha inválida.'),
});
export type LoginBody = z.infer<typeof LoginBody>;

export const MeResponse = z.object({ user: SessionUser });
export type MeResponse = z.infer<typeof MeResponse>;

export const NewPassword = z
  .string()
  .min(10, 'A senha precisa ter pelo menos 10 caracteres.')
  .max(256, 'A senha pode ter no máximo 256 caracteres.');

export const PasswordResetRequestBody = z.object({ email: Email });
export type PasswordResetRequestBody = z.infer<typeof PasswordResetRequestBody>;

export const TokenPasswordBody = z.object({
  token: z.string().min(1, 'Link inválido ou expirado.'),
  password: NewPassword,
});
export type TokenPasswordBody = z.infer<typeof TokenPasswordBody>;
