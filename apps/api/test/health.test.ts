import { sql } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { stageTemplates } from '../src/db/schema.js';
import { createTestContext } from './helpers.js';

it('GET /api/health responde e alcança o banco', async () => {
  const t = await createTestContext();
  const r = await t.app.inject({ method: 'GET', url: '/api/health' });
  expect(r.statusCode).toBe(200);
  expect(r.json()).toEqual({ ok: true, db: true });
  await t.close();
});

it('migração criou todas as tabelas e os modelos de etapa', async () => {
  const t = await createTestContext();
  const { rows } = await t.db.execute(sql`select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_name in ('organizations','users','sessions','auth_tokens','projects','project_access','project_leaders','stage_templates','zones','items','item_stages','checklist_tasks','item_notes','photos','documents','milestones','client_pendings','change_events','feed_entries','progress_snapshots')`);
  expect(rows[0]?.n).toBe(20);
  const tpl = await t.db.select().from(stageTemplates);
  expect(tpl.map((x) => x.key).sort()).toEqual(['civil', 'equipment']);
  await t.close();
});

it('erro desconhecido vira 404 no formato padrão', async () => {
  const t = await createTestContext();
  const r = await t.app.inject({ method: 'GET', url: '/api/nao-existe' });
  expect(r.statusCode).toBe(404);
  expect(r.json()).toEqual({ error: { code: 'not_found', message: 'Não encontrado.' } });
  await t.close();
});
