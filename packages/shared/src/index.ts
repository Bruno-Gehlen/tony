import { z } from 'zod';

// Mensagens padrão do zod em português (vale para todo o processo: shared e API usam a mesma instância).
z.config(z.locales.pt());

export * from './dates.js';
export * from './constants.js';
export * from './progress.js';
export * from './demo.js';
export * from './fixture.js';
export * from './api/auth.js';
export * from './api/admin.js';
export * from './api/structure.js';
export * from './api/editing.js';
export * from './api/overview.js';
export * from './api/files.js';
export * from './api/report.js';
