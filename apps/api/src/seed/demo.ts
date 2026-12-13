import { DEMO_PROJECT } from '@tony/shared';
import type { Db } from '../db/client.js';
import { insertProjectData } from './insert.js';

/** Cria a usina de demonstração (a dos esboços) com o acesso e os líderes informados. */
export async function seedDemoProject(
  db: Db,
  opts: { accessOrgIds: string[]; leaderIds: string[] },
): Promise<{ projectId: string; itemIds: Record<string, string>; stageIds: Record<string, string> }> {
  const { projectId, itemIds, stageIds } = await insertProjectData(db, DEMO_PROJECT, opts);
  return { projectId, itemIds, stageIds };
}
