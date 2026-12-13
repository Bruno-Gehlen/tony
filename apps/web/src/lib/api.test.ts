import { describe, expect, it } from 'vitest';
import { server, http, HttpResponse } from '../../test/msw';
import { api, ApiError } from './api';

describe('api()', () => {
  it('GET não manda X-Requested-With; POST manda e serializa JSON', async () => {
    const seen: { method: string; xrw: string | null; ct: string | null; body: unknown }[] = [];
    server.use(
      http.all('/api/echo', async ({ request }) => {
        seen.push({
          method: request.method,
          xrw: request.headers.get('x-requested-with'),
          ct: request.headers.get('content-type'),
          body: request.method === 'GET' ? null : await request.json(),
        });
        return HttpResponse.json({ ok: true });
      }),
    );
    await api('/api/echo');
    await api('/api/echo', { method: 'POST', body: { a: 1 } });
    expect(seen[0]).toMatchObject({ method: 'GET', xrw: null });
    expect(seen[1]).toEqual({ method: 'POST', xrw: 'tony', ct: 'application/json', body: { a: 1 } });
  });

  it('erro da API vira ApiError com code, message e fields', async () => {
    server.use(
      http.post('/api/x', () =>
        HttpResponse.json(
          { error: { code: 'invalid', message: 'Dados inválidos.', fields: { email: 'E-mail inválido.' } } },
          { status: 400 },
        ),
      ),
    );
    const err = await api('/api/x', { method: 'POST', body: {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 400,
      code: 'invalid',
      message: 'Dados inválidos.',
      fields: { email: 'E-mail inválido.' },
    });
  });

  it('204 devolve undefined', async () => {
    server.use(http.delete('/api/x', () => new HttpResponse(null, { status: 204 })));
    expect(await api('/api/x', { method: 'DELETE' })).toBeUndefined();
  });

  it('falha de rede vira ApiError network com mensagem em pt-BR', async () => {
    server.use(http.get('/api/x', () => HttpResponse.error()));
    const err = await api('/api/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 0,
      code: 'network',
      message: 'Sem conexão. Verifique a internet e tente de novo.',
    });
  });
});
