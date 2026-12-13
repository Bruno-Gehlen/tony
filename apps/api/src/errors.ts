import type { FastifyError, FastifyInstance } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function httpError(
  status: number,
  code: string,
  message: string,
  fields?: Record<string, string>,
): AppError {
  return new AppError(status, code, message, fields);
}

interface ErrorBody {
  error: { code: string; message: string; fields?: Record<string, string> };
}

function body(code: string, message: string, fields?: Record<string, string>): ErrorBody {
  return { error: fields ? { code, message, fields } : { code, message } };
}

function fieldsFrom(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) {
  const fields: Record<string, string> = {};
  for (const i of issues) {
    const key = i.path.map(String).join('.') || '_';
    fields[key] ??= i.message;
  }
  return fields;
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((_req, reply) => {
    reply.status(404).send(body('not_found', 'Não encontrado.'));
  });

  app.setErrorHandler((err: FastifyError | AppError | ZodError, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send(body(err.code, err.message, err.fields));
    }
    if (err instanceof ZodError) {
      return reply.status(400).send(body('invalid', 'Dados inválidos.', fieldsFrom(err.issues)));
    }
    if (hasZodFastifySchemaValidationErrors(err)) {
      const fields = fieldsFrom(
        err.validation.map((v) => ({
          path: v.instancePath.split('/').filter(Boolean),
          message: v.message ?? 'Valor inválido.',
        })),
      );
      return reply.status(400).send(body('invalid', 'Dados inválidos.', fields));
    }
    if ((err as FastifyError).validation) {
      return reply.status(400).send(body('invalid', 'Dados inválidos.'));
    }
    req.log.error({ err }, 'erro inesperado');
    return reply.status(500).send(body('internal', 'Erro inesperado. Tente de novo.'));
  });
}
