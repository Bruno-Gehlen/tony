import { createHmac, timingSafeEqual } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { storedFiles } from '../db/schema.js';
import { SIGNED_URL_TTL_SECONDS, type Storage } from './storage.js';

/** Prefixo das URLs servidas pela própria API (rota em `routes/stored-files.ts`). */
export const FILES_PATH = '/api/arquivos/';


/**
 * Armazenamento no próprio Postgres (tabela `stored_files`). As URLs entregues ao navegador apontam
 * para a API e levam validade e assinatura HMAC, como as pré-assinadas do S3: quem tem o link lê ou
 * envia aquele arquivo por 10 minutos, e só ele.
 */
export interface PgStorage extends Storage {
  readonly kind: 'postgres';
  checkPut(key: string, query: Record<string, string | undefined>): { ok: true; contentType: string; maxBytes: number } | { ok: false };
  checkGet(key: string, query: Record<string, string | undefined>): { ok: true; downloadName?: string } | { ok: false };
}

export function isPgStorage(s: Storage): s is PgStorage {
  return (s as Partial<PgStorage>).kind === 'postgres';
}

const encodeKey = (key: string) => key.split('/').map(encodeURIComponent).join('/');

export function createPgStorage(db: Db, opts: { secret: string | Buffer }): PgStorage {
  const sign = (parts: string[]) => createHmac('sha256', opts.secret).update(parts.join('\n')).digest('base64url');
  const expiry = () => String(Math.floor(Date.now() / 1000) + SIGNED_URL_TTL_SECONDS);
  const valid = (expected: string, given: string | undefined, exp: string | undefined) => {
    if (!given || !exp || !/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return false;
    const a = Buffer.from(expected);
    const b = Buffer.from(given);
    return a.length === b.length && timingSafeEqual(a, b);
  };

  return {
    kind: 'postgres',
    async presignPut(key, contentType, maxBytes) {
      const exp = expiry();
      const sig = sign(['put', key, exp, contentType, String(maxBytes)]);
      const q = new URLSearchParams({ exp, ct: contentType, max: String(maxBytes), sig });
      // O cabeçalho anti-CSRF da API vale também para o envio.
      return { url: `${FILES_PATH}${encodeKey(key)}?${q}`, headers: { 'Content-Type': contentType, 'X-Requested-With': 'tony' } };
    },
    async presignGet(key, o) {
      const exp = expiry();
      const dl = o?.downloadName ?? '';
      const q = new URLSearchParams({ exp, ...(dl ? { dl } : {}), sig: sign(['get', key, exp, dl]) });
      return `${FILES_PATH}${encodeKey(key)}?${q}`;
    },
    checkPut(key, q) {
      const ct = q.ct ?? '';
      const max = q.max ?? '';
      if (!/^\d+$/.test(max) || !valid(sign(['put', key, q.exp ?? '', ct, max]), q.sig, q.exp)) return { ok: false };
      return { ok: true, contentType: ct, maxBytes: Number(max) };
    },
    checkGet(key, q) {
      const dl = q.dl ?? '';
      if (!valid(sign(['get', key, q.exp ?? '', dl]), q.sig, q.exp)) return { ok: false };
      return dl ? { ok: true, downloadName: dl } : { ok: true };
    },
    async head(key) {
      const [row] = await db
        .select({ size: storedFiles.size, contentType: storedFiles.contentType })
        .from(storedFiles)
        .where(eq(storedFiles.key, key));
      return row ?? null;
    },
    async get(key) {
      const [row] = await db.select({ body: storedFiles.body }).from(storedFiles).where(eq(storedFiles.key, key));
      if (!row) throw new Error(`Arquivo inexistente: ${key}`);
      return row.body;
    },
    async put(key, body, contentType) {
      await db
        .insert(storedFiles)
        .values({ key, contentType, size: body.length, body })
        .onConflictDoUpdate({
          target: storedFiles.key,
          set: { contentType, size: body.length, body, createdAt: sql`now()` },
        });
    },
    async delete(key) {
      await db.delete(storedFiles).where(eq(storedFiles.key, key));
    },
  };
}
