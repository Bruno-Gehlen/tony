import { STAGE_TEMPLATES } from '@tony/shared';
import { sql } from 'drizzle-orm';
import type { Db } from './client.js';
import { stageTemplates } from './schema.js';

export async function ensureStageTemplates(db: Db): Promise<void> {
  for (const [key, tpl] of Object.entries(STAGE_TEMPLATES)) {
    await db
      .insert(stageTemplates)
      .values({ key, name: tpl.name, stages: tpl.stages })
      .onConflictDoUpdate({
        target: stageTemplates.key,
        set: { name: tpl.name, stages: sql`excluded.stages` },
      });
  }
}
