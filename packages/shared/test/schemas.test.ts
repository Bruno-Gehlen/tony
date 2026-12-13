import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { IsoDateSchema, LoginBody, PasswordResetRequestBody } from '../src/index.js';

describe('esquemas', () => {
  it('data aceita só anos de 2000 a 2100', () => {
    expect(IsoDateSchema.safeParse('2000-01-01').success).toBe(true);
    expect(IsoDateSchema.safeParse('2100-12-31').success).toBe(true);
    for (const d of ['1999-12-31', '2101-01-01', '9999-12-31', '0100-01-01']) {
      const r = IsoDateSchema.safeParse(d);
      expect(r.success).toBe(false);
      expect(r.error!.issues[0]!.message).toBe('Use uma data entre 2000 e 2100.');
    }
  });

  it('e-mail e senha do login têm tamanho máximo', () => {
    const long = `${'a'.repeat(250)}@x.com`;
    const r = LoginBody.safeParse({ email: long, password: 'x' });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]!.message).toBe('E-mail inválido.');
    const p = LoginBody.safeParse({ email: 'a@b.com', password: 'x'.repeat(257) });
    expect(p.success).toBe(false);
    expect(p.error!.issues[0]!.message).toBe('Senha inválida.');
    expect(LoginBody.safeParse({ email: 'a@b.com', password: 'x'.repeat(256) }).success).toBe(true);
    const reset = PasswordResetRequestBody.safeParse({ email: long });
    expect(reset.success).toBe(false);
    expect(reset.error!.issues[0]!.message).toBe('E-mail inválido.');
  });

  it('mensagens padrão do zod saem em português', () => {
    const r = z.object({ a: z.string() }).safeParse({ a: 1 });
    expect(r.error!.issues[0]!.message).toMatch(/^Entrada inválida/);
    const e = z.enum(['x', 'y']).safeParse('z');
    expect(e.error!.issues[0]!.message).toMatch(/^Opção inválida/);
  });
});
