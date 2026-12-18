import type { FastifyInstance } from 'fastify';
import { DOCUMENT_MAX_BYTES, PHOTO_MAX_BYTES } from '@tony/shared';
import { httpError } from '../errors.js';
import { FILES_PATH, type PgStorage } from '../storage/postgres.js';

/** Tipos que o navegador mostra sem executar nada; o resto sempre baixa como anexo. */
const INLINE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']);

const attachment = (name: string) => `attachment; filename*=UTF-8''${encodeURIComponent(name)}`;

/** Envio e leitura de arquivos guardados no Postgres, pelos links assinados de `createPgStorage`. */
export async function storedFileRoutes(app: FastifyInstance, opts: { storage: PgStorage }) {
  const { storage } = opts;
  const keyOf = (params: unknown) => (params as { '*': string })['*'];
  const queryOf = (q: unknown) => q as Record<string, string | undefined>;

  app.get(`${FILES_PATH}*`, async (request, reply) => {
    const key = keyOf(request.params);
    const check = storage.checkGet(key, queryOf(request.query));
    if (!check.ok) throw httpError(403, 'forbidden', 'Link inválido ou vencido.');
    const meta = await storage.head(key);
    if (!meta) throw httpError(404, 'not_found', 'Arquivo não encontrado.');
    const body = await storage.get(key);
    reply
      .header('Content-Type', meta.contentType)
      .header('Content-Length', String(body.length))
      .header('Cache-Control', 'private, max-age=600')
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'");
    if (check.downloadName) reply.header('Content-Disposition', attachment(check.downloadName));
    else if (!INLINE_TYPES.has(meta.contentType)) reply.header('Content-Disposition', attachment(key.split('/').pop()!));
    return reply.send(body);
  });

  // Corpo cru (qualquer tipo) só nesta rota: o resto da API continua só com JSON.
  await app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser(
      '*',
      { parseAs: 'buffer', bodyLimit: Math.max(PHOTO_MAX_BYTES, DOCUMENT_MAX_BYTES) },
      (_req, body, done) => done(null, body),
    );
    scope.put(`${FILES_PATH}*`, async (request, reply) => {
      const key = keyOf(request.params);
      const check = storage.checkPut(key, queryOf(request.query));
      if (!check.ok) throw httpError(403, 'forbidden', 'Link inválido ou vencido.');
      const type = (request.headers['content-type'] ?? '').split(';')[0]!.trim();
      if (type !== check.contentType) throw httpError(403, 'forbidden', 'Tipo de arquivo diferente do autorizado.');
      const body = request.body as Buffer | undefined;
      if (!Buffer.isBuffer(body) || body.length !== check.maxBytes) {
        throw httpError(413, 'too_large', 'Tamanho do arquivo diferente do autorizado.');
      }
      await storage.put(key, body, check.contentType);
      return reply.status(204).send();
    });
  });
}
