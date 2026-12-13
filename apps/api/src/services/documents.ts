import {
  DOCUMENT_CONTENT_TYPES,
  DOCUMENT_MAX_BYTES,
  type DocumentDto,
  type DocumentUploadRequest,
  type SessionUser,
} from '@tony/shared';
import { and, asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { documents } from '../db/schema.js';
import { httpError } from '../errors.js';

export type DocumentRow = typeof documents.$inferSelect;

const notFound = () => httpError(404, 'not_found', 'Não encontrado.');

export const documentDto = (d: DocumentRow): DocumentDto => ({
  id: d.id,
  name: d.name,
  category: d.category,
  contentType: d.contentType,
  sizeBytes: d.sizeBytes,
  createdAt: d.createdAt.toISOString(),
});

async function publishDocuments(app: FastifyInstance, projectId: string): Promise<void> {
  try {
    await app.deps.bus.publish(projectId, { type: 'documents', audience: 'all' });
  } catch (err) {
    app.log.error({ err }, 'falha ao publicar evento de tempo real');
  }
}

export async function requestDocumentUpload(
  app: FastifyInstance,
  user: SessionUser,
  projectId: string,
  body: DocumentUploadRequest,
): Promise<{ documentId: string; uploadUrl: string; headers: Record<string, string> }> {
  if (!(DOCUMENT_CONTENT_TYPES as readonly string[]).includes(body.contentType)) {
    throw httpError(415, 'unsupported_type', 'Formato não aceito.');
  }
  if (body.size > DOCUMENT_MAX_BYTES) throw httpError(413, 'too_large', 'Documento maior que 100 MB.');
  const { db, storage } = app.deps;
  const [row] = await db
    .insert(documents)
    .values({
      projectId,
      status: 'pending',
      name: body.name,
      category: body.category,
      storageKey: 'pending',
      contentType: body.contentType,
      sizeBytes: body.size,
      uploadedBy: user.id,
    })
    .returning({ id: documents.id });
  const documentId = row!.id;
  const key = `projects/${projectId}/documents/${documentId}`;
  await db.update(documents).set({ storageKey: key }).where(eq(documents.id, documentId));
  const put = await storage.presignPut(key, body.contentType, body.size);
  return { documentId, uploadUrl: put.url, headers: put.headers };
}

export async function confirmDocument(app: FastifyInstance, documentId: string): Promise<DocumentRow> {
  const { db, storage } = app.deps;
  const [doc] = await db.select().from(documents).where(eq(documents.id, documentId));
  if (!doc) throw notFound();
  if (doc.status === 'ready') return doc;
  const head = await storage.head(doc.storageKey);
  if (!head) throw httpError(400, 'upload_missing', 'Envio do documento não encontrado. Tente de novo.');
  if (head.size > DOCUMENT_MAX_BYTES) {
    await storage.delete(doc.storageKey);
    throw httpError(413, 'too_large', 'Documento maior que 100 MB.');
  }
  // `status = 'pending'` na condição: confirmações simultâneas não publicam duas vezes.
  const [ready] = await db
    .update(documents)
    .set({ status: 'ready', sizeBytes: head.size })
    .where(and(eq(documents.id, documentId), eq(documents.status, 'pending')))
    .returning();
  if (!ready) {
    const [again] = await db.select().from(documents).where(eq(documents.id, documentId));
    if (!again) throw notFound();
    return again;
  }
  await publishDocuments(app, ready.projectId);
  return ready;
}

export async function listDocuments(app: FastifyInstance, projectId: string): Promise<DocumentRow[]> {
  return app.deps.db
    .select()
    .from(documents)
    .where(and(eq(documents.projectId, projectId), eq(documents.status, 'ready')))
    .orderBy(asc(documents.createdAt), asc(documents.id));
}

/** URL assinada de download (só documentos prontos). A permissão já foi checada pela rota. */
export async function documentDownloadUrl(app: FastifyInstance, documentId: string): Promise<string> {
  const [doc] = await app.deps.db.select().from(documents).where(eq(documents.id, documentId));
  if (!doc || doc.status !== 'ready') throw notFound();
  return app.deps.storage.presignGet(doc.storageKey, { downloadName: doc.name });
}

export async function deleteDocument(app: FastifyInstance, documentId: string): Promise<void> {
  const { db, storage } = app.deps;
  const [doc] = await db.delete(documents).where(eq(documents.id, documentId)).returning();
  if (!doc) throw notFound();
  try {
    await storage.delete(doc.storageKey);
  } catch (err) {
    app.log.error({ err, key: doc.storageKey }, 'falha ao apagar objeto do storage');
  }
  if (doc.status === 'ready') await publishDocuments(app, doc.projectId);
}
