export class ApiError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string>;
  /** Corpo JSON completo da resposta de erro (ex.: a importação devolve também `changes` e `errors`). */
  body?: unknown;

  constructor(status: number, code: string, message: string, fields?: Record<string, string>, body?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (fields) this.fields = fields;
    if (body !== undefined) this.body = body;
  }
}

export interface ApiInit {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  form?: FormData;
  signal?: AbortSignal;
}

export const NETWORK_MESSAGE = 'Sem conexão. Verifique a internet e tente de novo.';

let onUnauthorized: (() => void) | null = null;

/** Chamado num 401 fora de `/api/auth/*`: a sessão caiu (ver `createQueryClient`). */
export function setUnauthorizedHandler(fn: (() => void) | null): void {
  onUnauthorized = fn;
}

/** O caminho já começa com `/api`. Mutações levam `X-Requested-With: tony`. */
export async function api<T>(path: string, init: ApiInit = {}): Promise<T> {
  const method = init.method ?? 'GET';
  const headers: Record<string, string> = {};
  if (method !== 'GET') headers['X-Requested-With'] = 'tony';
  let body: BodyInit | undefined;
  if (init.form) {
    body = init.form;
  } else if (init.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(init.body);
  }

  let res: Response;
  try {
    res = await fetch(path, { method, headers, body, credentials: 'same-origin', signal: init.signal ?? null });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'network', NETWORK_MESSAGE);
  }

  if (res.status === 204) return undefined as T;

  const text = await res.text().catch(() => '');
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/')) onUnauthorized?.();
    const err = (json as { error?: { code?: string; message?: string; fields?: Record<string, string> } } | undefined)
      ?.error;
    throw new ApiError(res.status, err?.code ?? 'error', err?.message ?? `Erro ${res.status}.`, err?.fields, json);
  }
  return json as T;
}

/** PUT direto na URL pré-assinada: sem cookies e sem `X-Requested-With`; só os cabeçalhos devolvidos pela API. */
export function uploadToStorage(
  url: string,
  headers: Record<string, string>,
  file: Blob,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.withCredentials = false;
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new ApiError(xhr.status, 'upload', 'Não foi possível enviar o arquivo. Tente de novo.'));
    };
    xhr.onerror = () => reject(new ApiError(0, 'network', NETWORK_MESSAGE));
    xhr.send(file);
  });
}
