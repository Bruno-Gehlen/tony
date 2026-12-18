import { DEMO_PROJECT, type DemoProjectData } from '@tony/shared';
import type { Db } from '../db/client.js';
import { insertProjectData } from './insert.js';

/** Cria a usina de demonstração (a Orizon oficial) com o acesso e os líderes informados. */
export async function seedDemoProject(
  db: Db,
  opts: { accessOrgIds: string[]; leaderIds: string[] },
  data: DemoProjectData = DEMO_PROJECT,
): Promise<{ projectId: string; itemIds: Record<string, string>; stageIds: Record<string, string> }> {
  const { projectId, itemIds, stageIds } = await insertProjectData(db, data, opts);
  return { projectId, itemIds, stageIds };
}
