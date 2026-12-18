import {
  DocumentResponse,
  DocumentUploadRequest,
  DocumentUploadResponse,
  DocumentsResponse,
  EventsResponse,
  OkResponse,
  PhotoConfirm,
  PhotoResponse,
  PhotoUpdate,
  PhotoUploadRequest,
  PhotoUploadResponse,
  PhotosQuery,
  PhotosResponse,
  type SessionUser,
} from '@tony/shared';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loadProject, projectIdOf, type Access } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';
import { httpError } from '../errors.js';
import { confirmDocument, deleteDocument, documentDownloadUrl, documentDto, listDocuments, requestDocumentUpload } from '../services/documents.js';
import { confirmPhoto, deletePhoto, listPhotos, requestPhotoUpload, toPhotoDto, updatePhoto, type PhotoRow } from '../services/photos.js';
import { eq } from 'drizzle-orm';
import { items } from '../db/schema.js';

const ProjectParams = z.object({ projectId: z.string() });
const IdParams = z.object({ id: z.string() });

export async function fileRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db } = app.deps;

  /** Dono do recurso com o acesso pedido; recurso invisível ou inexistente responde 404. */
  const authorize = async (user: SessionUser, kind: 'photo' | 'document', id: string, access: Access): Promise<string> => {
    const projectId = await projectIdOf(db, kind, id);
    if (!projectId) throw httpError(404, 'not_found', 'Não encontrado.');
    await loadProject(app, user, projectId, access);
    return projectId;
  };

  const photoDto = async (p: PhotoRow) => {
    const [item] = p.itemId ? await db.select({ name: items.name, zoneId: items.zoneId }).from(items).where(eq(items.id, p.itemId)) : [];
    return toPhotoDto(app.deps.storage, { p, itemName: item?.name ?? null, zoneId: item?.zoneId ?? null });
  };

  r.post(
    '/api/projects/:projectId/photos/upload-url',
    { schema: { params: ProjectParams, body: PhotoUploadRequest, response: { 201: PhotoUploadResponse } } },
    async (request, reply) => {
      const user = requireUser(request);
      const project = await loadProject(app, user, request.params.projectId, 'write');
      return reply.status(201).send(await requestPhotoUpload(app, user, project.id, request.body));
    },
  );

  r.post(
    '/api/photos/:id/confirm',
    { schema: { params: IdParams, body: PhotoConfirm, response: { 200: PhotoResponse } } },
    async (request) => {
      const user = requireUser(request);
      await authorize(user, 'photo', request.params.id, 'write');
      return { photo: await photoDto(await confirmPhoto(app, user, request.params.id, request.body)) };
    },
  );

  r.patch(
    '/api/photos/:id',
    { schema: { params: IdParams, body: PhotoUpdate, response: { 200: PhotoResponse } } },
    async (request) => {
      await authorize(requireUser(request), 'photo', request.params.id, 'write');
      return { photo: await photoDto(await updatePhoto(app, request.params.id, request.body)) };
    },
  );

  r.delete(
    '/api/photos/:id',
    { schema: { params: IdParams, response: { 200: EventsResponse } } },
    async (request) => {
      const user = requireUser(request);
      await authorize(user, 'photo', request.params.id, 'write');
      const { events } = await deletePhoto(app, user, request.params.id);
      return { events: events.map((e) => ({ id: e.id, field: e.field, before: e.before, after: e.after })) };
    },
  );

  r.get(
    '/api/projects/:projectId/photos',
    { schema: { params: ProjectParams, querystring: PhotosQuery, response: { 200: PhotosResponse } } },
    async (request) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'read');
      return listPhotos(app, project.id, request.query);
    },
  );

  r.post(
    '/api/projects/:projectId/documents/upload-url',
    { schema: { params: ProjectParams, body: DocumentUploadRequest, response: { 201: DocumentUploadResponse } } },
    async (request, reply) => {
      const user = requireUser(request);
      const project = await loadProject(app, user, request.params.projectId, 'write');
      return reply.status(201).send(await requestDocumentUpload(app, user, project.id, request.body));
    },
  );

  r.post(
    '/api/documents/:id/confirm',
    { schema: { params: IdParams, response: { 200: DocumentResponse } } },
    async (request) => {
      await authorize(requireUser(request), 'document', request.params.id, 'write');
      return { document: documentDto(await confirmDocument(app, request.params.id)) };
    },
  );

  r.get(
    '/api/projects/:projectId/documents',
    { schema: { params: ProjectParams, response: { 200: DocumentsResponse } } },
    async (request) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'read');
      return { documents: (await listDocuments(app, project.id)).map(documentDto) };
    },
  );

  r.get('/api/documents/:id/download', { schema: { params: IdParams } }, async (request, reply) => {
    await authorize(requireUser(request), 'document', request.params.id, 'read');
    return reply.redirect(await documentDownloadUrl(app, request.params.id), 302);
  });

  r.delete(
    '/api/documents/:id',
    { schema: { params: IdParams, response: { 200: OkResponse } } },
    async (request) => {
      await authorize(requireUser(request), 'document', request.params.id, 'write');
      await deleteDocument(app, request.params.id);
      return { ok: true as const };
    },
  );
}
