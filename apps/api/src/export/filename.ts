/** Trecho seguro para nome de arquivo em `Content-Disposition` (código do projeto etc.). */
export const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, '_');
