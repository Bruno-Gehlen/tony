import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createTestContext, type TestContext } from './helpers.js';

const CSRF = { 'x-requested-with': 'tony' };

describe('armazenamento no Postgres', () => {
  let ctx: TestContext;
  beforeEach(async () => {
    ctx = await createTestContext({ storage: 'postgres' });
  });
  afterEach(async () => {
    await ctx.close();
  });

  async function upload(key: string, body: Buffer, contentType: string) {
    const target = await ctx.storage.presignPut(key, contentType, body.length);
    return ctx.app.inject({ method: 'PUT', url: target.url, headers: target.headers, payload: body });
  }

  it('envio pelo link assinado grava e a leitura devolve o mesmo conteúdo', async () => {
    const body = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]);
    const target = await ctx.storage.presignPut('projects/p/photos/f/original', 'image/jpeg', body.length);
    expect(target.url.startsWith('/api/arquivos/')).toBe(true);
    expect(target.headers['x-requested-with'] ?? target.headers['X-Requested-With']).toBe('tony');
    const put = await ctx.app.inject({ method: 'PUT', url: target.url, headers: target.headers, payload: body });
    expect(put.statusCode).toBe(204);

    expect(await ctx.storage.head('projects/p/photos/f/original')).toEqual({ size: 6, contentType: 'image/jpeg' });
    expect(await ctx.storage.get('projects/p/photos/f/original')).toEqual(body);

    const url = await ctx.storage.presignGet('projects/p/photos/f/original');
    const res = await ctx.app.inject({ method: 'GET', url });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.rawPayload).toEqual(body);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('put e delete pelo código (miniaturas) funcionam', async () => {
    await ctx.storage.put('a/thumb.webp', Buffer.from('x'), 'image/webp');
    await ctx.storage.put('a/thumb.webp', Buffer.from('yy'), 'image/webp');
    expect(await ctx.storage.head('a/thumb.webp')).toEqual({ size: 2, contentType: 'image/webp' });
    await ctx.storage.delete('a/thumb.webp');
    expect(await ctx.storage.head('a/thumb.webp')).toBeNull();
    await ctx.storage.delete('a/thumb.webp');
  });

  it('assinatura adulterada ou de outro arquivo é recusada', async () => {
    await ctx.storage.put('a/x', Buffer.from('x'), 'image/png');
    await ctx.storage.put('a/y', Buffer.from('y'), 'image/png');
    const url = await ctx.storage.presignGet('a/x');
    const other = url.replace('/a/x?', '/a/y?');
    expect((await ctx.app.inject({ method: 'GET', url: other })).statusCode).toBe(403);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/arquivos/a/x' })).statusCode).toBe(403);
  });

  it('link de leitura vencido é recusado', async () => {
    await ctx.storage.put('a/x', Buffer.from('x'), 'image/png');
    const url = new URL(await ctx.storage.presignGet('a/x'), 'http://h');
    url.searchParams.set('exp', String(Math.floor(Date.now() / 1000) - 1));
    expect((await ctx.app.inject({ method: 'GET', url: url.pathname + url.search })).statusCode).toBe(403);
  });

  it('arquivo inexistente → 404', async () => {
    const url = await ctx.storage.presignGet('nao/existe');
    expect((await ctx.app.inject({ method: 'GET', url })).statusCode).toBe(404);
  });

  it('envio com tipo diferente do assinado é recusado', async () => {
    const target = await ctx.storage.presignPut('a/x', 'image/png', 3);
    const res = await ctx.app.inject({
      method: 'PUT',
      url: target.url,
      headers: { ...CSRF, 'content-type': 'text/html' },
      payload: Buffer.from('abc'),
    });
    expect(res.statusCode).toBe(403);
    expect(await ctx.storage.head('a/x')).toBeNull();
  });

  it('envio com tamanho diferente do assinado é recusado', async () => {
    const target = await ctx.storage.presignPut('a/x', 'image/png', 3);
    const res = await ctx.app.inject({ method: 'PUT', url: target.url, headers: target.headers, payload: Buffer.from('abcd') });
    expect(res.statusCode).toBe(413);
    expect(await ctx.storage.head('a/x')).toBeNull();
  });

  it('download com nome usa attachment', async () => {
    expect((await upload('d/1', Buffer.from('%PDF'), 'application/pdf')).statusCode).toBe(204);
    const url = await ctx.storage.presignGet('d/1', { downloadName: 'Relatório 1.pdf' });
    const res = await ctx.app.inject({ method: 'GET', url });
    expect(res.headers['content-disposition']).toBe("attachment; filename*=UTF-8''Relat%C3%B3rio%201.pdf");
  });

  it('tipo que o navegador executaria (HTML, SVG) nunca abre inline', async () => {
    expect((await upload('d/2', Buffer.from('<script>1</script>'), 'text/html')).statusCode).toBe(204);
    const res = await ctx.app.inject({ method: 'GET', url: await ctx.storage.presignGet('d/2') });
    expect(res.headers['content-disposition']).toMatch(/^attachment/);
    expect(res.headers['content-security-policy']).toContain('sandbox');
  });
});

describe('configuração do armazenamento', () => {
  it('padrão é o Postgres; S3 só com STORAGE=s3', () => {
    expect(loadConfig({ DATABASE_URL: 'postgres://x/y' }).storage).toBe('postgres');
    expect(loadConfig({ DATABASE_URL: 'postgres://x/y', STORAGE: 's3' }).storage).toBe('s3');
  });
});
