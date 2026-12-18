import {
  PHOTO_CONTENT_TYPES,
  PHOTO_MAX_BYTES,
  type PhotoConfirm,
  type PhotoUpdate,
  type PhotoDto,
  type PhotoUploadRequest,
  type PhotosQuery,
  type SessionUser,
} from '@tony/shared';
import { and, desc, eq, gte, lt, lte } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { isUuid } from '../access/guard.js';
import { items, photos } from '../db/schema.js';
import { httpError } from '../errors.js';
import type { Storage } from '../storage/storage.js';
import { publishAfterCommit, recordChanges, transact, type ChangeEventRow } from './changes.js';
import type { DbOrTx, Tx } from './project-data.js';

export type PhotoRow = typeof photos.$inferSelect;

const notFound = () => httpError(404, 'not_found', 'Não encontrado.');
const keyBase = (projectId: string, photoId: string) => `projects/${projectId}/photos/${photoId}`;

export async function requestPhotoUpload(
  app: FastifyInstance,
  user: SessionUser,
  projectId: string,
  body: PhotoUploadRequest,
): Promise<{ photoId: string; uploadUrl: string; headers: Record<string, string> }> {
  if (!(PHOTO_CONTENT_TYPES as readonly string[]).includes(body.contentType)) {
    throw httpError(415, 'unsupported_type', 'Formato não aceito. Envie JPG, PNG ou WebP.');
  }
  if (body.size > PHOTO_MAX_BYTES) throw httpError(413, 'too_large', 'Foto maior que 20 MB.');
  const { db, storage } = app.deps;
  if (body.itemId) {
    if (!isUuid(body.itemId)) throw notFound();
    const [item] = await db
      .select({ id: items.id })
      .from(items)
      .where(and(eq(items.id, body.itemId), eq(items.projectId, projectId)));
    if (!item) throw notFound();
  }
  const [row] = await db
    .insert(photos)
    .values({
      projectId,
      itemId: body.itemId ?? null,
      status: 'pending',
      originalKey: 'pending',
      contentType: body.contentType,
      sizeBytes: body.size,
      uploadedBy: user.id,
    })
    .returning({ id: photos.id });
  const photoId = row!.id;
  const key = `${keyBase(projectId, photoId)}/original`;
  await db.update(photos).set({ originalKey: key }).where(eq(photos.id, photoId));
  const put = await storage.presignPut(key, body.contentType, body.size);
  return { photoId, uploadUrl: put.url, headers: put.headers };
}

async function resize(source: Buffer, width: number): Promise<Buffer> {
  return sharp(source).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
}

/** Confirma o envio: gera miniaturas, marca a foto como pronta e grava `photo.added` (uma vez só). */
export async function confirmPhoto(
  app: FastifyInstance,
  user: SessionUser,
  photoId: string,
  body: PhotoConfirm,
): Promise<PhotoRow> {
  const { storage } = app.deps;
  return transact(app, async (tx) => {
    // A trava da linha vem antes de tudo: confirmações simultâneas ficam em fila e a segunda vê `ready`.
    const [p] = await tx.select().from(photos).where(eq(photos.id, photoId)).for('update');
    if (!p) throw notFound();
    if (p.status === 'ready') return p;

    const head = await storage.head(p.originalKey);
    if (!head) throw httpError(400, 'upload_missing', 'Envio da foto não encontrado. Tente de novo.');
    if (head.size > PHOTO_MAX_BYTES) {
      await storage.delete(p.originalKey);
      throw httpError(413, 'too_large', 'Foto maior que 20 MB.');
    }

    const base = keyBase(p.projectId, p.id);
    let thumb: Buffer;
    let medium: Buffer;
    try {
      const original = await storage.get(p.originalKey);
      [thumb, medium] = await Promise.all([resize(original, 480), resize(original, 1600)]);
    } catch {
      throw httpError(400, 'invalid_image', 'Não foi possível ler a imagem. Envie outra foto.');
    }
    const thumbKey = `${base}/thumb.webp`;
    const mediumKey = `${base}/medium.webp`;
    await storage.put(thumbKey, thumb, 'image/webp');
    await storage.put(mediumKey, medium, 'image/webp');

    const [ready] = await tx
      .update(photos)
      .set({
        status: 'ready',
        thumbKey,
        mediumKey,
        sizeBytes: head.size,
        caption: body.caption ?? null,
        origin: body.origin,
        takenAt: body.takenAt ? new Date(body.takenAt) : app.deps.clock(),
      })
      .where(eq(photos.id, p.id))
      .returning();
    await recordChanges(tx, app, user, p.projectId, [
      { itemId: p.itemId, entity: 'photo', entityId: p.id, field: 'added', before: null, after: p.id },
    ]);
    publishAfterCommit(tx, p.projectId, { type: 'photos', audience: 'all' });
    return ready!;
  });
}

/** Muda legenda, origem e/ou data (quando foi tirada) de uma foto pronta. Sem evento no histórico: só avisa as telas abertas. */
export async function updatePhoto(app: FastifyInstance, photoId: string, body: PhotoUpdate): Promise<PhotoRow> {
  return transact(app, async (tx) => {
    const [p] = await tx.select().from(photos).where(eq(photos.id, photoId)).for('update');
    if (!p || p.status !== 'ready') throw notFound();
    const set: Partial<PhotoRow> = {};
    if (body.caption !== undefined) set.caption = body.caption === '' ? null : body.caption;
    if (body.origin !== undefined) set.origin = body.origin;
    if (body.takenAt !== undefined) set.takenAt = new Date(body.takenAt);
    const [row] = await tx.update(photos).set(set).where(eq(photos.id, p.id)).returning();
    publishAfterCommit(tx, p.projectId, { type: 'photos', audience: 'all' });
    return row!;
  });
}

/**
 * Apaga a linha e grava `photo.removed` (se estava pronta). Trava a linha antes do `recordChanges`.
 * Devolve as chaves do storage: quem chama apaga os objetos depois do commit.
 */
export async function removePhoto(
  tx: Tx,
  app: FastifyInstance,
  user: SessionUser,
  photoId: string,
  opts: { revertsEventId?: number } = {},
): Promise<{ events: ChangeEventRow[]; keys: string[] }> {
  const [p] = await tx.select().from(photos).where(eq(photos.id, photoId)).for('update');
  if (!p) throw notFound();
  await tx.delete(photos).where(eq(photos.id, p.id));
  if (p.status === 'ready') publishAfterCommit(tx, p.projectId, { type: 'photos', audience: 'all' });
  const keys = [p.originalKey, p.thumbKey, p.mediumKey].filter((k): k is string => !!k);
  if (p.status !== 'ready') return { events: [], keys };
  const events = await recordChanges(
    tx,
    app,
    user,
    p.projectId,
    [{ itemId: p.itemId, entity: 'photo', entityId: p.id, field: 'removed', before: p.id, after: null }],
    opts,
  );
  return { events, keys };
}

export async function deleteStorageObjects(app: FastifyInstance, keys: string[]): Promise<void> {
  for (const key of keys) {
    try {
      await app.deps.storage.delete(key);
    } catch (err) {
      app.log.error({ err, key }, 'falha ao apagar objeto do storage');
    }
  }
}

export async function deletePhoto(app: FastifyInstance, user: SessionUser, photoId: string): Promise<{ events: ChangeEventRow[] }> {
  const { events, keys } = await transact(app, (tx) => removePhoto(tx, app, user, photoId));
  await deleteStorageObjects(app, keys);
  return { events };
}

type PhotoJoin = { p: PhotoRow; itemName: string | null; zoneId: string | null };

export async function toPhotoDto(storage: Storage, { p, itemName, zoneId }: PhotoJoin): Promise<PhotoDto> {
  const [thumbUrl, mediumUrl, originalUrl] = await Promise.all([
    storage.presignGet(p.thumbKey ?? p.originalKey),
    storage.presignGet(p.mediumKey ?? p.originalKey),
    storage.presignGet(p.originalKey),
  ]);
  return {
    id: p.id,
    itemId: p.itemId,
    itemName,
    zoneId,
    caption: p.caption,
    origin: p.origin,
    takenAt: p.takenAt ? p.takenAt.toISOString() : null,
    thumbUrl,
    mediumUrl,
    originalUrl,
  };
}

export async function listPhotos(
  app: FastifyInstance,
  projectId: string,
  q: PhotosQuery,
): Promise<{ photos: PhotoDto[]; nextBefore: string | null }> {
  const { db, storage } = app.deps;
  const conds = [eq(photos.projectId, projectId), eq(photos.status, 'ready')];
  if (q.itemId) conds.push(eq(photos.itemId, q.itemId));
  if (q.zoneId) conds.push(eq(items.zoneId, q.zoneId));
  if (q.origin) conds.push(eq(photos.origin, q.origin));
  if (q.from) conds.push(gte(photos.takenAt, new Date(q.from)));
  if (q.to) conds.push(lte(photos.takenAt, new Date(q.to)));
  if (q.before) conds.push(lt(photos.takenAt, new Date(q.before)));
  const rows = await db
    .select({ p: photos, itemName: items.name, zoneId: items.zoneId })
    .from(photos)
    .leftJoin(items, eq(items.id, photos.itemId))
    .where(and(...conds))
    .orderBy(desc(photos.takenAt), desc(photos.id))
    .limit(q.limit + 1);
  const page = rows.slice(0, q.limit);
  return {
    photos: await Promise.all(page.map((r) => toPhotoDto(storage, r))),
    nextBefore: rows.length > q.limit ? page.at(-1)!.p.takenAt!.toISOString() : null,
  };
}

/** As fotos mais recentes do item (detalhe do item). */
export async function latestItemPhotos(db: DbOrTx, storage: Storage, itemId: string, limit = 3) {
  const rows = await db
    .select({ id: photos.id, key: photos.thumbKey })
    .from(photos)
    .where(and(eq(photos.itemId, itemId), eq(photos.status, 'ready')))
    .orderBy(desc(photos.takenAt), desc(photos.id))
    .limit(limit);
  return Promise.all(rows.map(async (r) => ({ id: r.id, thumbUrl: await storage.presignGet(r.key!) })));
}
