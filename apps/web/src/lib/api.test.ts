import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server, http, HttpResponse } from '../../test/msw';
import { api, ApiError, uploadToStorage } from './api';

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

describe('uploadToStorage()', () => {
  class FakeXhr {
    static last: FakeXhr;
    method = '';
    url = '';
    withCredentials: boolean | undefined;
    headers: Record<string, string> = {};
    sent: unknown;
    status = 200;
    upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor() {
      FakeXhr.last = this;
    }
    open(method: string, url: string) {
      this.method = method;
      this.url = url;
    }
    setRequestHeader(k: string, v: string) {
      this.headers[k] = v;
    }
    send(body: unknown) {
      this.sent = body;
    }
  }

  beforeEach(() => vi.stubGlobal('XMLHttpRequest', FakeXhr));
  afterEach(() => vi.unstubAllGlobals());

  it('faz PUT só com os cabeçalhos dados, sem cookies, e informa o progresso', async () => {
    const file = new Blob(['x']);
    const progress: number[] = [];
    const done = uploadToStorage('https://storage.test/p?sig=1', { 'Content-Type': 'image/png' }, file, (f) => progress.push(f));
    const xhr = FakeXhr.last;
    expect(xhr.method).toBe('PUT');
    expect(xhr.url).toBe('https://storage.test/p?sig=1');
    expect(xhr.withCredentials).toBe(false);
    expect(xhr.headers).toEqual({ 'Content-Type': 'image/png' });
    expect(xhr.sent).toBe(file);
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 });
    xhr.upload.onprogress?.({ lengthComputable: false, loaded: 0, total: 0 });
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 4, total: 4 });
    expect(progress).toEqual([0.25, 1]);
    xhr.onload?.();
    await expect(done).resolves.toBeUndefined();
  });

  it('status fora de 2xx rejeita com ApiError; erro de rede também', async () => {
    const bad = uploadToStorage('https://storage.test/p', {}, new Blob(['x']));
    FakeXhr.last.status = 403;
    FakeXhr.last.onload?.();
    await expect(bad).rejects.toMatchObject({ name: 'ApiError', status: 403, code: 'upload' });

    const down = uploadToStorage('https://storage.test/p', {}, new Blob(['x']));
    FakeXhr.last.onerror?.();
    await expect(down).rejects.toMatchObject({ status: 0, code: 'network' });
  });
});
