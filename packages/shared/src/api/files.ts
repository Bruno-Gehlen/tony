import { z } from 'zod';

export const PHOTO_MAX_BYTES = 20 * 1024 * 1024;
export const DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;
export const PHOTO_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const DOCUMENT_CONTENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
  'image/vnd.dwg',
  'application/acad',
] as const;
export const DOCUMENT_CATEGORIES = ['contrato', 'art', 'licenca', 'manual', 'relatorio', 'outro'] as const;

const SizeSchema = z.number({ error: 'Informe o tamanho do arquivo.' }).int('Informe o tamanho do arquivo.').min(1, 'Arquivo vazio.');
const IsoInstant = z.iso.datetime({ offset: true, error: 'Use uma data e hora ISO 8601.' });

export const PhotoUploadRequest = z.object({
  itemId: z.uuid({ error: 'Identificador inválido.' }).optional(),
  contentType: z.string().min(1, 'Informe o tipo do arquivo.'),
  size: SizeSchema,
});
export type PhotoUploadRequest = z.infer<typeof PhotoUploadRequest>;

export const UploadUrlResponse = z.object({
  uploadUrl: z.string(),
  headers: z.record(z.string(), z.string()),
});

export const PhotoUploadResponse = UploadUrlResponse.extend({ photoId: z.string() });
export const DocumentUploadResponse = UploadUrlResponse.extend({ documentId: z.string() });

export const PhotoConfirm = z.object({
  caption: z.string().trim().max(500, 'Legenda muito longa.').optional(),
  origin: z.enum(['factory', 'site'], { error: 'Informe a origem da foto.' }),
  takenAt: IsoInstant.optional(),
});
export type PhotoConfirm = z.infer<typeof PhotoConfirm>;

export const PhotoDto = z.object({
  id: z.string(),
  itemId: z.string().nullable(),
  itemName: z.string().nullable(),
  zoneId: z.string().nullable(),
  caption: z.string().nullable(),
  origin: z.enum(['factory', 'site']).nullable(),
  takenAt: z.string().nullable(),
  thumbUrl: z.string(),
  mediumUrl: z.string(),
  originalUrl: z.string(),
});
export type PhotoDto = z.infer<typeof PhotoDto>;

export const PhotoResponse = z.object({ photo: PhotoDto });

/** Edição de uma foto já enviada: legenda (vazia apaga), origem e quando foi tirada. */
export const PhotoUpdate = z
  .object({
    caption: z.string().trim().max(500, 'Legenda muito longa.').optional(),
    origin: z.enum(['factory', 'site'], { error: 'Informe a origem da foto.' }).optional(),
    takenAt: IsoInstant.optional(),
  })
  .refine((b) => b.caption !== undefined || b.origin !== undefined || b.takenAt !== undefined, { error: 'Nada para alterar.' });
export type PhotoUpdate = z.infer<typeof PhotoUpdate>;

export const PhotosQuery = z.object({
  zoneId: z.uuid({ error: 'Identificador inválido.' }).optional(),
  itemId: z.uuid({ error: 'Identificador inválido.' }).optional(),
  origin: z.enum(['factory', 'site']).optional(),
  from: IsoInstant.optional(),
  to: IsoInstant.optional(),
  before: IsoInstant.optional(),
  limit: z.coerce.number().int().min(1, 'Use de 1 a 100.').max(100, 'Use de 1 a 100.').default(40),
});
export type PhotosQuery = z.infer<typeof PhotosQuery>;

export const PhotosResponse = z.object({ photos: z.array(PhotoDto), nextBefore: z.string().nullable() });
export type PhotosResponse = z.infer<typeof PhotosResponse>;

export const DocumentUploadRequest = z.object({
  name: z.string().trim().min(1, 'Informe o nome do documento.').max(200, 'Nome muito longo.'),
  category: z.enum(DOCUMENT_CATEGORIES, { error: 'Escolha uma categoria.' }),
  contentType: z.string().min(1, 'Informe o tipo do arquivo.'),
  size: SizeSchema,
});
export type DocumentUploadRequest = z.infer<typeof DocumentUploadRequest>;

export const DocumentDto = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(DOCUMENT_CATEGORIES),
  contentType: z.string(),
  sizeBytes: z.number(),
  createdAt: z.string(),
});
export type DocumentDto = z.infer<typeof DocumentDto>;

export const DocumentResponse = z.object({ document: DocumentDto });
export const DocumentsResponse = z.object({ documents: z.array(DocumentDto) });
export const OkResponse = z.object({ ok: z.literal(true) });
