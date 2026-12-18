import { type DemoProjectData } from '@tony/shared';
import { FIXTURE_PROJECT } from '@tony/shared/fixture';
import { hashPassword } from '../src/auth/passwords.js';
import type { Db } from '../src/db/client.js';
import { eq } from 'drizzle-orm';
import { clientPendings, documents, milestones, organizations, users } from '../src/db/schema.js';
import { insertProjectData } from '../src/seed/insert.js';
import { SENHA_TESTE } from './helpers.js';

export interface Ref {
  id: string;
  email: string;
}
export interface OrgRef {
  id: string;
}
export interface ProjectRef {
  id: string;
  itemIds: Record<string, string>;
  stageIds: Record<string, string>;
  /** documento pronto já cadastrado no projeto */
  documentId: string;
  milestoneId: string;
  pendingId: string;
}
export interface World {
  factory: OrgRef;
  clientA: OrgRef;
  clientB: OrgRef;
  admin: Ref;
  leader: Ref;
  otherLeader: Ref;
  clientUserA: Ref;
  clientUserB: Ref;
  projectA: ProjectRef;
  projectB: ProjectRef;
}

export async function seedWorld(db: Db): Promise<World> {
  const orgs = await db
    .insert(organizations)
    .values([
      { name: 'Fábrica', kind: 'factory' },
      { name: 'Prefeitura A', kind: 'client' },
      { name: 'Prefeitura B', kind: 'client' },
    ])
    .returning();
  const [factory, clientA, clientB] = orgs as [(typeof orgs)[0], (typeof orgs)[0], (typeof orgs)[0]];

  const passwordHash = await hashPassword(SENHA_TESTE);
  const mk = (orgId: string, name: string, email: string, role: 'admin' | 'leader' | 'client') => ({
    orgId,
    name,
    email,
    role,
    passwordHash,
  });
  const rows = await db
    .insert(users)
    .values([
      mk(factory.id, 'Ana Admin', 'admin@exemplo.com', 'admin'),
      mk(factory.id, 'Lia Líder', 'leader@exemplo.com', 'leader'),
      mk(factory.id, 'Otto Líder', 'otherleader@exemplo.com', 'leader'),
      mk(clientA.id, 'Cris Cliente A', 'clientea@exemplo.com', 'client'),
      mk(clientB.id, 'Beto Cliente B', 'clienteb@exemplo.com', 'client'),
    ])
    .returning({ id: users.id, email: users.email });
  const [admin, leader, otherLeader, clientUserA, clientUserB] = rows as [Ref, Ref, Ref, Ref, Ref];

  const dataA: DemoProjectData = {
    ...FIXTURE_PROJECT,
    zones: FIXTURE_PROJECT.zones.filter((z) => ['Z1', 'Z3'].includes(z.code)),
    items: FIXTURE_PROJECT.items.filter((i) => ['MR-01', 'CT-01', 'EC-01'].includes(i.tag)),
  };
  const a = await insertProjectData(db, dataA, {
    accessOrgIds: [clientA.id],
    leaderIds: [leader.id],
    createdBy: admin.id,
  });

  const mr = FIXTURE_PROJECT.items.find((i) => i.tag === 'MR-01')!;
  const dataB: DemoProjectData = {
    ...FIXTURE_PROJECT,
    code: '0512',
    name: 'UTM Outra Prefeitura',
    zones: FIXTURE_PROJECT.zones.filter((z) => z.code === 'Z1'),
    items: [mr],
    milestones: [],
    pendings: [],
  };
  const b = await insertProjectData(db, dataB, { accessOrgIds: [clientB.id], leaderIds: [] });

  const mkDoc = async (projectId: string) => {
    const [d] = await db
      .insert(documents)
      .values({
        projectId,
        status: 'ready',
        name: 'Contrato.pdf',
        category: 'contrato',
        storageKey: `projects/${projectId}/documents/seed`,
        contentType: 'application/pdf',
        sizeBytes: 1000,
        uploadedBy: admin.id,
      })
      .returning({ id: documents.id });
    return d!.id;
  };
  const firstId = async (table: typeof milestones | typeof clientPendings, projectId: string) => {
    const [r] = await db.select({ id: table.id }).from(table).where(eq(table.projectId, projectId)).limit(1);
    return r?.id ?? '';
  };
  const docA = await mkDoc(a.projectId);
  const docB = await mkDoc(b.projectId);

  return {
    factory,
    clientA,
    clientB,
    admin,
    leader,
    otherLeader,
    clientUserA,
    clientUserB,
    projectA: { id: a.projectId, itemIds: a.itemIds, stageIds: a.stageIds, documentId: docA, milestoneId: await firstId(milestones, a.projectId), pendingId: await firstId(clientPendings, a.projectId) },
    projectB: { id: b.projectId, itemIds: b.itemIds, stageIds: b.stageIds, documentId: docB, milestoneId: '', pendingId: '' },
  };
}
